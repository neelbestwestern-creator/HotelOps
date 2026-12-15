import calendar
import hashlib
import json
from datetime import timedelta
from decimal import Decimal
from django.db import transaction
from django.db.models import Count
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.generics import ListAPIView
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView
from core.models import Property, Membership
from core.permissions import membership_for
from core.team import Conflict, log
from .exports import table_export
from .models import ReportSnapshot, MetricRecord, Expense, ChargebackCase, WorkItem, Event, Assignment


def decimal_sum(rows, key):
    values = [Decimal(str(row[key])) for row in rows if row.get(key) is not None]
    return sum(values, Decimal(0)) if values else None


def ratio(numerator, denominator, multiplier=1):
    if numerator is None or not denominator:
        return None
    return str((numerator / denominator * multiplier).quantize(Decimal("0.01")))


def metrics(rows):
    available, sold, revenue = (decimal_sum(rows, key) for key in ["available_rooms", "sold_rooms", "room_revenue"])
    result = {
        "available_room_nights": str(available) if available is not None else None,
        "sold_room_nights": str(sold) if sold is not None else None,
        "room_revenue": str(revenue) if revenue is not None else None,
        "occupancy_percent": ratio(sold, available, 100),
        "adr": ratio(revenue, sold),
        "revpar": ratio(revenue, available),
    }
    for key in ["budget_revenue", "prior_year_revenue"]:
        # Compare only like-for-like days that have the comparator, and expose the count.
        paired = [row for row in rows if row.get(key) is not None]
        comparator, actual = decimal_sum(paired, key), decimal_sum(paired, "room_revenue")
        result[key] = str(comparator) if comparator is not None else None
        result[key + "_days"] = len(paired)
        result[key + "_variance"] = str(actual - comparator) if comparator is not None else None
        result[key + "_variance_percent"] = (
            ratio(actual - comparator, comparator, 100) if comparator is not None else None
        )
    return result


class ReportInput(serializers.Serializer):
    property_ids = serializers.ListField(child=serializers.UUIDField(), min_length=1, max_length=20)
    start_date = serializers.DateField()
    end_date = serializers.DateField()
    period = serializers.ChoiceField(choices=["weekly", "monthly", "annual"])
    to_date = serializers.BooleanField(default=False)
    executive_summary = serializers.CharField(max_length=3000, allow_blank=True, default="")
    action_plan = serializers.CharField(max_length=3000, allow_blank=True, default="")

    def validate(self, values):
        start, end, today = values["start_date"], values["end_date"], timezone.localdate()
        if end < start or end > today:
            raise ValidationError("Choose a completed date range or the current period to date.")
        period = values["period"]
        if period == "weekly":
            valid_start = start.weekday() == 0
            expected = start + timedelta(days=6)
        elif period == "monthly":
            valid_start = start.day == 1
            expected = start.replace(day=calendar.monthrange(start.year, start.month)[1])
        else:
            valid_start = start.month == 1 and start.day == 1
            expected = start.replace(month=12, day=31)
        if (
            not valid_start
            or (values["to_date"] and not (end == today and start <= today <= expected))
            or (not values["to_date"] and (end != expected or end >= today))
        ):
            raise ValidationError(
                "Use calendar weeks (Monday–Sunday), months or years; an open period must be labeled to-date and end today."
            )
        if len(set(values["property_ids"])) != len(values["property_ids"]):
            raise ValidationError("Duplicate properties.")
        return values


class ReportOutput(serializers.Serializer):
    id = serializers.IntegerField()
    start_date = serializers.DateField()
    end_date = serializers.DateField()
    period = serializers.CharField()
    to_date = serializers.BooleanField()
    snapshot = serializers.JSONField()
    sha256 = serializers.CharField()
    created_at = serializers.DateTimeField()
    approved_at = serializers.DateTimeField(allow_null=True)


def allowed_properties(user):
    return Membership.objects.filter(user=user, is_active=True, role="gm").values_list("property_id", flat=True)


def report_for(user, property_id, pk):
    membership_for(user, property_id, "manage_team")
    report = get_object_or_404(ReportSnapshot, pk=pk, properties__id=property_id)
    allowed = set(allowed_properties(user))
    if not set(report.properties.values_list("pk", flat=True)).issubset(allowed):
        raise PermissionDenied("All properties in a combined report require current GM access.")
    return report


def build_snapshot(properties, values):
    start, end = values["start_date"], values["end_date"]
    dates = {(start + timedelta(days=index)).isoformat() for index in range((end - start).days + 1)}
    snapshot = {
        "executive_summary": values["executive_summary"],
        "action_plan": values["action_plan"],
        "basis": "Confirmed manual source records; platform expenses and operations are recorded activity, not a substitute for a complete accounting ledger.",
        "properties": [],
        "portfolio": {},
    }
    all_rows = {}
    for prop in properties:
        records = list(
            MetricRecord.objects.filter(property=prop, business_date__range=(start, end)).select_related("source")
        )
        performance = [row for row in records if row.dataset == "performance"]
        currencies = sorted({row.payload["currency"] for row in performance})
        row = {
            "id": str(prop.pk),
            "code": prop.code,
            "name": prop.name,
            "metrics": {},
            "missing_performance_dates": sorted(dates - {record.business_date.isoformat() for record in performance}),
            "missing_labor_dates": sorted(
                dates - {record.business_date.isoformat() for record in records if record.dataset == "labor"}
            ),
            "sources": [
                {
                    "record_id": record.pk,
                    "dataset": record.dataset,
                    "payload": record.payload,
                    "import_id": record.source_id,
                    "checksum": record.source.checksum,
                    "source_time": record.source.source_time.isoformat(),
                    "source_reference": record.source.source_reference,
                }
                for record in records
            ],
            "labor": {},
            "expenses": {},
            "chargebacks": {},
        }
        for currency in currencies:
            data = [record.payload for record in performance if record.payload["currency"] == currency]
            row["metrics"][currency] = metrics(data)
            all_rows.setdefault(currency, []).extend(data)
        labor = [record.payload for record in records if record.dataset == "labor"]
        for currency in {item["currency"] for item in labor}:
            data = [item for item in labor if item["currency"] == currency]
            row["labor"][currency] = {
                key: str(total) if (total := decimal_sum(data, key)) is not None else None
                for key in ["worked_hours", "labor_cost", "scheduled_hours", "forecast_hours", "budget_cost"]
            }
        expenses = list(
            Expense.objects.filter(
                property=prop, business_date__range=(start, end), status__in=["approved", "reconciled"]
            ).values("id", "currency", "amount", "category", "gl_code", "business_date")
        )
        row["expense_records"] = [
            {**item, "amount": str(item["amount"]), "business_date": item["business_date"].isoformat()}
            for item in expenses
        ]
        for currency in {item["currency"] for item in expenses}:
            row["expenses"][currency] = str(sum(item["amount"] for item in expenses if item["currency"] == currency))
        # Deadline cohort is explicit; it is not booked cash or an outcome-date revenue total.
        cases = list(
            ChargebackCase.objects.filter(property=prop, deadline__date__range=(start, end)).values(
                "id", "currency", "amount", "recovered_amount", "status", "outcome"
            )
        )
        row["chargeback_basis"] = "Cases with response deadlines in this period; outcomes as of snapshot creation."
        for currency in {item["currency"] for item in cases}:
            closed = [item for item in cases if item["currency"] == currency and item["status"] == "closed"]
            recovered = sum((item["recovered_amount"] for item in closed), Decimal(0))
            disputed = sum((item["amount"] for item in closed), Decimal(0))
            wins = len([item for item in closed if item["outcome"] == "won"])
            row["chargebacks"][currency] = {
                "closed_cases": len(closed),
                "recovered_amount": str(recovered),
                "lost_amount": str(disputed - recovered),
                "dollar_recovery_percent": ratio(recovered, disputed, 100),
                "case_win_percent": ratio(Decimal(wins), Decimal(len(closed)), 100),
            }
        row["work"] = list(
            WorkItem.objects.filter(property=prop, due_date__range=(start, end)).values(
                "id", "kind", "title", "status", "due_date", "cost"
            )
        )
        for item in row["work"]:
            item["due_date"], item["cost"] = item["due_date"].isoformat(), str(item["cost"])
        row["events"] = list(
            Event.objects.filter(property=prop, start_date__lte=end, end_date__gte=start).values(
                "id", "title", "source_url", "rationale", "demand"
            )
        )
        row["checklists"] = list(
            Assignment.objects.filter(property=prop, business_date__range=(start, end))
            .values("status")
            .annotate(count=Count("id"))
        )
        snapshot["properties"].append(row)
    snapshot["portfolio"] = {currency: metrics(rows) for currency, rows in all_rows.items()}
    return snapshot


class ReportPagination(PageNumberPagination):
    # Snapshots include source lineage; never send an entire report archive at once.
    page_size = 5


class ReportListView(ListAPIView):
    serializer_class = ReportOutput
    pagination_class = ReportPagination

    def get_queryset(self):
        member = membership_for(self.request.user, self.kwargs["property_id"], "manage_team")
        disallowed = Property.objects.filter(company=member.property.company).exclude(
            pk__in=allowed_properties(self.request.user)
        )
        return (
            ReportSnapshot.objects.filter(properties=member.property).exclude(properties__in=disallowed).order_by("-id")
        )

    @extend_schema(request=ReportInput, responses={201: ReportOutput})
    @transaction.atomic
    def post(self, request, property_id):
        member = membership_for(request.user, property_id, "manage_team")
        data = ReportInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        requested = set(values["property_ids"])
        if member.property.pk not in requested or not requested.issubset(set(allowed_properties(request.user))):
            raise PermissionDenied("Select the current hotel and only properties you manage.")
        properties = list(
            Property.objects.select_for_update()
            .filter(pk__in=requested, company=member.property.company)
            .order_by("pk")
        )
        if len(properties) != len(requested):
            raise PermissionDenied("Combined reports must belong to one company.")
        snapshot = build_snapshot(properties, values)
        sha = hashlib.sha256(json.dumps(snapshot, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
        report = ReportSnapshot.objects.create(
            company=member.property.company,
            start_date=values["start_date"],
            end_date=values["end_date"],
            period=values["period"],
            to_date=values["to_date"],
            snapshot=snapshot,
            sha256=sha,
            created_by=request.user,
        )
        report.properties.set(properties)
        log(request.user, member.property, "report.created", report.pk)
        return Response(ReportOutput(report).data, status=201)


class ReportApproveView(APIView):
    @extend_schema(request=None, responses=ReportOutput)
    @transaction.atomic
    def post(self, request, property_id, pk):
        report_for(request.user, property_id, pk)
        report = ReportSnapshot.objects.select_for_update().get(pk=pk)
        if report.approved_at:
            return Response(ReportOutput(report).data)
        report.approved_at, report.approved_by = timezone.now(), request.user
        report.save(update_fields=["approved_at", "approved_by"])
        log(request.user, Property.objects.get(pk=property_id), "report.approved", report.pk)
        return Response(ReportOutput(report).data)


class ReportExportView(APIView):
    @extend_schema(
        responses={
            (200, "application/pdf"): bytes,
            (200, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"): bytes,
        }
    )
    def get(self, request, property_id, pk, kind):
        report = report_for(request.user, property_id, pk)
        if kind not in ["pdf", "xlsx"]:
            raise ValidationError("Use PDF or XLSX.")
        snapshot = report.snapshot
        digest = hashlib.sha256(json.dumps(snapshot, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
        if digest != report.sha256:
            raise Conflict("Report integrity check failed.")
        title = f"HotelOps {report.period} {report.start_date}–{report.end_date} | {'TO DATE' if report.to_date else 'CLOSED PERIOD'} | {'APPROVED' if report.approved_at else 'DRAFT'}"
        rows = [
            ["Snapshot", str(report.pk), report.sha256],
            ["Created", report.created_at.isoformat(), snapshot["basis"]],
        ]
        for key in ["executive_summary", "action_plan"]:
            text = snapshot[key]
            for index in range(0, len(text), 500):
                rows.append([key, "", text[index : index + 500]])
        for currency, values in snapshot["portfolio"].items():
            rows.extend(
                [
                    ["Portfolio " + currency, key, value if value is not None else "Missing / undefined"]
                    for key, value in values.items()
                ]
            )
        for prop in snapshot["properties"]:
            name = prop["code"]
            for key in ["missing_performance_dates", "missing_labor_dates"]:
                dates = prop[key]
                rows.append([name, key, f"{len(dates)} missing days"])
                rows.extend([[name, key, ", ".join(dates[index : index + 12])] for index in range(0, len(dates), 12)])
            for section in ["metrics", "labor", "expenses", "chargebacks"]:
                for currency, values in prop[section].items():
                    if isinstance(values, dict):
                        rows.extend(
                            [
                                [
                                    name + " " + currency,
                                    section + " / " + key,
                                    value if value is not None else "Missing / undefined",
                                ]
                                for key, value in values.items()
                            ]
                        )
                    else:
                        rows.append([name + " " + currency, section, values])
            rows.append([name, "Chargeback cohort", prop["chargeback_basis"]])
            for source in prop["sources"]:
                rows.append(
                    [
                        name,
                        "Source",
                        f"{source['dataset']} | import {source['import_id']} | {source['source_time']} | {source['source_reference']}",
                    ]
                )
                if source["dataset"] in ["str", "scores"]:
                    rows.extend(
                        [
                            [name, source["dataset"] + " / " + key, str(value)]
                            for key, value in source["payload"].items()
                        ]
                    )
            for section in ["checklists", "work", "events"]:
                for value in prop[section]:
                    for key, item in value.items():
                        rows.append([name, section + " / " + key, str(item)])
        return table_export(title, ["Property / section", "Measure", "Value"], rows, kind, f"ownership-{report.pk}")
