import csv
import hashlib
from datetime import timedelta
from decimal import Decimal
from io import StringIO
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.generics import ListAPIView
from rest_framework.parsers import MultiPartParser
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView
from core.permissions import membership_for
from core.team import Conflict, log
from .models import Integration, ImportRun, MetricRecord

PROVIDERS = [
    "hotelkey",
    "autoclerk",
    "str_costar",
    "ihg",
    "best_western",
    "n2pricing",
    "inn_flow",
    "canary",
    "authorized_rates",
    "manual",
]


def money(required=True):
    return serializers.DecimalField(
        max_digits=14, decimal_places=2, min_value=0, required=required, allow_null=not required
    )


class DailyInput(serializers.Serializer):
    business_date = serializers.DateField()
    dimension = serializers.CharField(max_length=120, default="total")
    currency = serializers.RegexField(r"^[A-Z]{3}$", default="USD")


class PerformanceInput(DailyInput):
    available_rooms = serializers.IntegerField(min_value=0, max_value=100000)
    sold_rooms = serializers.IntegerField(min_value=0, max_value=100000)
    room_revenue = money()
    budget_revenue = money(False)
    prior_year_revenue = money(False)

    def validate(self, values):
        if values["sold_rooms"] > values["available_rooms"]:
            raise ValidationError("Sold room nights exceed available room nights.")
        if values["dimension"] != "total":
            raise ValidationError("Performance rows must be property totals to avoid double counting.")
        if values["sold_rooms"] == 0 and values["room_revenue"] != 0:
            raise ValidationError("Room revenue with zero sold nights requires source correction.")
        return values


class LaborInput(DailyInput):
    worked_hours = money()
    labor_cost = money()
    scheduled_hours = money(False)
    forecast_hours = money(False)
    budget_cost = money(False)

    def validate_dimension(self, value):
        if value != "total":
            raise ValidationError("Import property totals; do not mix department subtotals with totals.")
        return value


class STRInput(DailyInput):
    period_end = serializers.DateField()
    mpi = money()
    ari = money()
    rgi = money()

    def validate(self, values):
        if values["period_end"] < values["business_date"]:
            raise ValidationError("Period end precedes its start.")
        return values


class ScoreInput(DailyInput):
    score = serializers.DecimalField(max_digits=10, decimal_places=3, min_value=0)
    scale_max = serializers.DecimalField(max_digits=10, decimal_places=3, min_value=Decimal("0.001"))

    def validate(self, values):
        if values["score"] > values["scale_max"]:
            raise ValidationError("Score exceeds its scale.")
        return values


class RateInput(DailyInput):
    room_type = serializers.CharField(max_length=80)
    current_bar = money()
    comparable_rate = money()
    occupancy = serializers.DecimalField(max_digits=5, decimal_places=2, min_value=0, max_value=100)
    pickup = serializers.IntegerField(min_value=-100000, max_value=100000)
    pace = serializers.IntegerField(min_value=-100000, max_value=100000)
    tax_basis = serializers.ChoiceField(choices=["included", "excluded"])
    cancellation_basis = serializers.CharField(max_length=100)
    group_rate = money(False)
    corporate_rate = money(False)
    comparable_property = serializers.CharField(max_length=160, required=False, allow_blank=True)
    comparable_source_url = serializers.URLField(max_length=1000, required=False, allow_blank=True)

    def validate_comparable_source_url(self, value):
        if value and not value.startswith("https://"):
            raise ValidationError("Use an authorized HTTPS source link.")
        return value

    def validate(self, values):
        values["dimension"] = values["room_type"]
        return values


DATASETS = {
    "performance": PerformanceInput,
    "labor": LaborInput,
    "str": STRInput,
    "scores": ScoreInput,
    "rates": RateInput,
}


class IntegrationInput(serializers.Serializer):
    provider = serializers.ChoiceField(choices=PROVIDERS)
    dataset = serializers.ChoiceField(choices=list(DATASETS))
    manual_enabled = serializers.BooleanField(default=False)
    mapping = serializers.DictField(child=serializers.CharField(max_length=100), default=dict)
    cadence_hours = serializers.IntegerField(min_value=1, max_value=8760, default=24)

    def validate(self, values):
        fields = set(DATASETS[values["dataset"]]().fields)
        if not set(values["mapping"]).issubset(fields):
            raise ValidationError("Mapping contains unknown canonical fields.")
        return values


class IntegrationOutput(IntegrationInput):
    id = serializers.IntegerField()
    mapping_version = serializers.IntegerField()
    version = serializers.IntegerField()
    status = serializers.CharField()
    status_detail = serializers.CharField()
    last_import_at = serializers.DateTimeField(allow_null=True)
    stale = serializers.SerializerMethodField()

    def get_stale(self, obj) -> bool:
        return obj.last_import_at is None or obj.last_import_at < timezone.now() - timedelta(hours=obj.cadence_hours)


class IntegrationListView(ListAPIView):
    serializer_class = IntegrationOutput

    def get_queryset(self):
        membership_for(self.request.user, self.kwargs["property_id"], "manage_team")
        return Integration.objects.filter(property_id=self.kwargs["property_id"]).order_by("provider", "dataset")

    @extend_schema(request=IntegrationInput, responses={201: IntegrationOutput})
    @transaction.atomic
    def post(self, request, property_id):
        member = membership_for(request.user, property_id, "manage_team")
        type(member.property).objects.select_for_update().get(pk=property_id)
        data = IntegrationInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        if Integration.objects.filter(
            property_id=property_id, provider=values["provider"], dataset=values["dataset"]
        ).exists():
            raise Conflict("This source and dataset already exist.")
        row = Integration.objects.create(property=member.property, **values)
        log(request.user, member.property, "integration.created", row.pk)
        return Response(IntegrationOutput(row).data, status=201)


class IntegrationUpdate(IntegrationInput):
    version = serializers.IntegerField(min_value=1)


class IntegrationDetailView(APIView):
    @extend_schema(request=IntegrationUpdate, responses=IntegrationOutput)
    @transaction.atomic
    def put(self, request, property_id, pk):
        member = membership_for(request.user, property_id, "manage_team")
        row = get_object_or_404(Integration.objects.select_for_update(), property=member.property, pk=pk)
        data = IntegrationUpdate(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        if values.pop("version") != row.version:
            raise Conflict("The integration changed. Reload first.")
        if values["provider"] != row.provider or values["dataset"] != row.dataset:
            raise ValidationError("Create a separate source to change provider or dataset.")
        if values["mapping"] != row.mapping:
            row.mapping_version += 1
        for key, value in values.items():
            setattr(row, key, value)
        row.version += 1
        row.save()
        log(request.user, member.property, "integration.updated", row.pk)
        return Response(IntegrationOutput(row).data)


class ImportInput(serializers.Serializer):
    file = serializers.FileField()
    source_time = serializers.DateTimeField()
    source_reference = serializers.CharField(max_length=300)


class ImportOutput(serializers.Serializer):
    id = serializers.IntegerField()
    integration_id = serializers.IntegerField()
    checksum = serializers.CharField()
    source_time = serializers.DateTimeField()
    source_reference = serializers.CharField()
    mapping_version = serializers.IntegerField()
    mapping = serializers.JSONField()
    rows = serializers.JSONField()
    errors = serializers.JSONField()
    totals = serializers.JSONField()
    status = serializers.CharField()
    correction_reason = serializers.CharField()
    created_at = serializers.DateTimeField()
    committed_at = serializers.DateTimeField(allow_null=True)


def normalize(raw, integration):
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ValidationError("Use a UTF-8 CSV export.") from exc
    reader = csv.DictReader(StringIO(text))
    if not reader.fieldnames or len(set(reader.fieldnames)) != len(reader.fieldnames):
        raise ValidationError("CSV must have unique column headings.")
    serializer = DATASETS[integration.dataset]
    mapping = integration.mapping or {key: key for key in serializer().fields}
    rows, errors, keys, totals = [], [], set(), {}
    try:
        for index, source in enumerate(reader, start=2):
            if index > 5001:
                raise ValidationError("Maximum 5,000 rows per import.")
            if None in source:
                errors.append({"line": index, "errors": {"columns": ["Row has extra columns."]}})
                continue
            mapped = {key: source[column] for key, column in mapping.items() if source.get(column) not in (None, "")}
            value = serializer(data=mapped)
            if not value.is_valid():
                errors.append({"line": index, "errors": value.errors})
                continue
            record = dict(value.data)
            key = (record["business_date"], record["dimension"])
            if key in keys:
                errors.append({"line": index, "errors": {"duplicate": ["Duplicate date/dimension in this file."]}})
                continue
            keys.add(key)
            rows.append(record)
            for field in ["room_revenue", "available_rooms", "sold_rooms", "labor_cost", "worked_hours"]:
                if field in record:
                    total_key = f"{record['currency']}:{field}"
                    totals[total_key] = str(Decimal(totals.get(total_key, "0")) + Decimal(str(record[field])))
    except csv.Error as exc:
        raise ValidationError("Malformed CSV export.") from exc
    if not rows and not errors:
        raise ValidationError("CSV contains no data rows.")
    return rows, errors, totals


class ImportPagination(PageNumberPagination):
    # A run may contain 5,000 validated rows; fetch one preview at a time.
    page_size = 1


class ImportListView(ListAPIView):
    serializer_class = ImportOutput
    pagination_class = ImportPagination
    parser_classes = [MultiPartParser]

    def get_queryset(self):
        membership_for(self.request.user, self.kwargs["property_id"], "manage_team")
        get_object_or_404(Integration, pk=self.kwargs["pk"], property_id=self.kwargs["property_id"])
        return ImportRun.objects.filter(integration_id=self.kwargs["pk"]).order_by("-id")

    @extend_schema(request=ImportInput, responses={201: ImportOutput})
    @transaction.atomic
    def post(self, request, property_id, pk):
        member = membership_for(request.user, property_id, "manage_team")
        integration = get_object_or_404(Integration.objects.select_for_update(), property=member.property, pk=pk)
        if not integration.manual_enabled:
            raise Conflict("GM must explicitly enable this manual fallback first.")
        data = ImportInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        if values["source_time"] > timezone.now():
            raise ValidationError("Source time cannot be in the future.")
        file = values["file"]
        if file.size > 2 * 1024 * 1024:
            raise ValidationError("CSV must be no larger than 2 MB.")
        raw = file.read()
        checksum = hashlib.sha256(raw).hexdigest()
        existing = (
            ImportRun.objects.filter(
                integration=integration,
                checksum=checksum,
                mapping_version=integration.mapping_version,
                source_time=values["source_time"],
                source_reference=values["source_reference"],
            )
            .exclude(status="rejected")
            .first()
        )
        if existing:
            return Response(ImportOutput(existing).data)
        rows, errors, totals = normalize(raw, integration)
        run = ImportRun.objects.create(
            integration=integration,
            checksum=checksum,
            source_time=values["source_time"],
            source_reference=values["source_reference"],
            mapping_version=integration.mapping_version,
            mapping=integration.mapping,
            rows=rows,
            errors=errors,
            totals=totals,
            status="invalid" if errors else "preview",
            created_by=request.user,
        )
        log(request.user, member.property, "import.preview", run.pk)
        return Response(ImportOutput(run).data, status=201)


class ImportConfirmInput(serializers.Serializer):
    checksum = serializers.CharField(max_length=64)
    correction_reason = serializers.CharField(max_length=2000, allow_blank=True, default="")
    source_totals_verified = serializers.BooleanField()


class ImportConfirmView(APIView):
    @extend_schema(request=ImportConfirmInput, responses=ImportOutput)
    @transaction.atomic
    def post(self, request, property_id, pk, run_id):
        member = membership_for(request.user, property_id, "manage_team")
        # Serialize imports across providers for the same hotel, preserving replacement lineage.
        type(member.property).objects.select_for_update().get(pk=property_id)
        integration = get_object_or_404(Integration.objects.select_for_update(), property=member.property, pk=pk)
        run = get_object_or_404(ImportRun.objects.select_for_update(), integration=integration, pk=run_id)
        data = ImportConfirmInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        if run.checksum != values["checksum"] or not values["source_totals_verified"]:
            raise ValidationError("Verify the preview checksum and reconcile totals to the source first.")
        if run.status == "committed":
            return Response(ImportOutput(run).data)
        if (
            run.status != "preview"
            or run.errors
            or run.mapping_version != integration.mapping_version
            or not integration.manual_enabled
        ):
            raise Conflict("Fix invalid rows or changed mapping and preview again before importing.")
        for row in run.rows:
            current = MetricRecord.objects.filter(
                property_id=property_id,
                dataset=integration.dataset,
                business_date=row["business_date"],
                dimension=row["dimension"],
            ).first()
            if current and current.payload != row and not values["correction_reason"].strip():
                raise Conflict(
                    "Existing values differ. A GM correction reason is required; original import history is preserved."
                )
            MetricRecord.objects.update_or_create(
                property_id=property_id,
                dataset=integration.dataset,
                business_date=row["business_date"],
                dimension=row["dimension"],
                defaults={"payload": row, "source": run},
            )
        run.status, run.committed_at, run.correction_reason = "committed", timezone.now(), values["correction_reason"]
        run.save()
        integration.last_import_at = run.committed_at
        integration.status = "manual_only"
        integration.status_detail = (
            "GM-confirmed manual import. Automated vendor feed remains blocked pending authorization and verification."
        )
        integration.save()
        log(request.user, member.property, "import.committed", run.pk)
        return Response(ImportOutput(run).data)


class DatasetOutput(serializers.Serializer):
    dataset = serializers.CharField()
    fields = serializers.JSONField()


class DatasetView(APIView):
    @extend_schema(responses=DatasetOutput(many=True))
    def get(self, request, property_id):
        membership_for(request.user, property_id, "manage_team")
        return Response(
            [
                {
                    "dataset": name,
                    "fields": [
                        {"name": key, "required": field.required, "type": type(field).__name__}
                        for key, field in serializer().fields.items()
                    ],
                }
                for name, serializer in DATASETS.items()
            ]
        )
