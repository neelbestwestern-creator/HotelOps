"""Current checklist status by shift-start date and employee, within role scope."""

from django.db.models import Count, Q
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView
from core.permissions import membership_for
from .exports import table_export
from .models import Assignment


class CompletionRange(serializers.Serializer):
    start_date = serializers.DateField()
    end_date = serializers.DateField()

    def validate(self, values):
        start, end = values["start_date"], values["end_date"]
        if end < start or (end - start).days > 365 or end > timezone.localdate():
            raise ValidationError("Choose up to 366 shift-start dates, ending no later than today.")
        return values


class CompletionEmployee(serializers.Serializer):
    user_id = serializers.IntegerField()
    username = serializers.CharField()
    assigned = serializers.IntegerField()
    draft = serializers.IntegerField()
    returned = serializers.IntegerField()
    submitted = serializers.IntegerField()
    reviewed = serializers.IntegerField()
    approved = serializers.IntegerField()
    overdue = serializers.IntegerField()


class CompletionOutput(CompletionRange):
    property_name = serializers.CharField()
    generated_at = serializers.DateTimeField()
    employees = CompletionEmployee(many=True)
    totals = serializers.DictField(child=serializers.IntegerField())


def completion_report(user, property_id, query):
    member = membership_for(user, property_id)
    form = CompletionRange(data=query)
    form.is_valid(raise_exception=True)
    now = timezone.now()
    rows = Assignment.objects.filter(
        property_id=property_id,
        business_date__range=(
            form.validated_data["start_date"],
            form.validated_data["end_date"],
        ),
    )
    if member.role == "employee":
        rows = rows.filter(assignee=user)
    elif member.role == "supervisor":
        rows = rows.filter(template__department=member.department)
    statuses = ["draft", "returned", "submitted", "reviewed", "approved"]
    grouped = (
        rows.values("assignee_id", "assignee__username")
        .annotate(
            assigned=Count("pk"),
            overdue=Count("pk", filter=Q(due_at__lt=now, status__in=["draft", "returned"])),
            **{status: Count("pk", filter=Q(status=status)) for status in statuses},
        )
        .order_by("assignee__username")
    )
    employees = [
        {
            "user_id": row["assignee_id"],
            "username": row["assignee__username"],
            **{key: row[key] for key in ["assigned", *statuses, "overdue"]},
        }
        for row in grouped
    ]
    return {
        **form.validated_data,
        "property_name": member.property.name,
        "generated_at": now,
        "employees": employees,
        "totals": {key: sum(row[key] for row in employees) for key in ["assigned", *statuses, "overdue"]},
    }


class CompletionView(APIView):
    @extend_schema(parameters=[CompletionRange], responses=CompletionOutput)
    def get(self, request, property_id):
        return Response(CompletionOutput(completion_report(request.user, property_id, request.query_params)).data)


class CompletionExportView(APIView):
    @extend_schema(
        parameters=[CompletionRange],
        responses={
            (200, "application/pdf"): bytes,
            (200, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"): bytes,
        },
    )
    def get(self, request, property_id, kind):
        report = completion_report(request.user, property_id, request.query_params)
        if kind not in ["pdf", "xlsx"]:
            raise ValidationError("Choose PDF or XLSX.")
        fields = ["assigned", "draft", "returned", "submitted", "reviewed", "approved", "overdue"]
        rows = [[row["username"], *[row[key] for key in fields]] for row in report["employees"]]
        rows.append(["Total", *[report["totals"][key] for key in fields]])
        return table_export(
            f"{report['property_name']} - Checklist status {report['start_date']} to {report['end_date']} "
            f"- Current status as of {report['generated_at'].isoformat()}",
            ["Employee", "Assigned", "Draft", "Returned", "Submitted", "Reviewed", "Approved", "Overdue"],
            rows,
            kind,
            "checklist-completion",
        )
