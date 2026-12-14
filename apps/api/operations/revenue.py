from datetime import timedelta
from decimal import Decimal, ROUND_HALF_UP
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.generics import ListAPIView
from rest_framework.response import Response
from rest_framework.views import APIView
from core.permissions import membership_for
from core.team import Conflict, log
from .models import Event, RatePolicy, Recommendation, MetricRecord


class EventInput(serializers.Serializer):
    title = serializers.CharField(max_length=200)
    start_date = serializers.DateField()
    end_date = serializers.DateField()
    venue = serializers.CharField(max_length=200)
    distance_miles = serializers.DecimalField(max_digits=7, decimal_places=2, min_value=0)
    source_url = serializers.URLField(max_length=1000)
    last_checked_at = serializers.DateTimeField()
    demand = serializers.ChoiceField(choices=["unknown", "low", "moderate", "high"])
    rationale = serializers.CharField(max_length=2000)
    historical_notes = serializers.CharField(max_length=2000, allow_blank=True, default="")

    def validate(self, values):
        if values["end_date"] < values["start_date"] or values["last_checked_at"] > timezone.now():
            raise ValidationError("Check event dates and source verification time.")
        if not values["source_url"].startswith("https://"):
            raise ValidationError("Use an HTTPS official or authorized source link.")
        return values


class EventOutput(EventInput):
    id = serializers.IntegerField()
    version = serializers.IntegerField()
    stale = serializers.SerializerMethodField()

    def get_stale(self, obj) -> bool:
        return obj.last_checked_at < timezone.now() - timedelta(days=7)


class EventListView(ListAPIView):
    serializer_class = EventOutput

    def get_queryset(self):
        membership_for(self.request.user, self.kwargs["property_id"])
        return Event.objects.filter(property_id=self.kwargs["property_id"]).order_by("start_date", "id")

    @extend_schema(request=EventInput, responses={201: EventOutput})
    @transaction.atomic
    def post(self, request, property_id):
        member = membership_for(request.user, property_id, "manage_team")
        type(member.property).objects.select_for_update().get(pk=property_id)
        data = EventInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        if Event.objects.filter(
            property_id=property_id, source_url=values["source_url"], start_date=values["start_date"]
        ).exists():
            raise Conflict("An event already exists for that source and start date.")
        row = Event.objects.create(property=member.property, **values)
        log(request.user, member.property, "event.created", row.pk)
        return Response(EventOutput(row).data, status=201)


class EventUpdate(EventInput):
    version = serializers.IntegerField(min_value=1)


class EventDetailView(APIView):
    @extend_schema(request=EventUpdate, responses=EventOutput)
    @transaction.atomic
    def put(self, request, property_id, pk):
        member = membership_for(request.user, property_id, "manage_team")
        type(member.property).objects.select_for_update().get(pk=property_id)
        row = get_object_or_404(Event.objects.select_for_update(), property_id=property_id, pk=pk)
        data = EventUpdate(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        if values.pop("version") != row.version:
            raise Conflict("The event changed. Reload first.")
        if (
            Event.objects.filter(
                property_id=property_id, source_url=values["source_url"], start_date=values["start_date"]
            )
            .exclude(pk=pk)
            .exists()
        ):
            raise Conflict("Another event already uses this source and date.")
        for key, value in values.items():
            setattr(row, key, value)
        row.version += 1
        row.save()
        log(request.user, member.property, "event.updated", row.pk)
        return Response(EventOutput(row).data)


class PolicyInput(serializers.Serializer):
    minimum = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0.01"))
    maximum = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0.01"))
    currency = serializers.RegexField(r"^[A-Z]{3}$", default="USD")
    max_age_hours = serializers.IntegerField(min_value=1, max_value=168, default=24)
    version = serializers.IntegerField(min_value=0)

    def validate(self, values):
        if values["minimum"] > values["maximum"]:
            raise ValidationError("Minimum exceeds maximum.")
        return values


class PolicyView(APIView):
    @extend_schema(responses=PolicyInput)
    def get(self, request, property_id):
        membership_for(request.user, property_id, "manage_team")
        return Response(PolicyInput(get_object_or_404(RatePolicy, property_id=property_id)).data)

    @extend_schema(request=PolicyInput, responses=PolicyInput)
    @transaction.atomic
    def put(self, request, property_id):
        member = membership_for(request.user, property_id, "manage_team")
        type(member.property).objects.select_for_update().get(pk=property_id)
        data = PolicyInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        current = RatePolicy.objects.filter(property_id=property_id).first()
        version = values.pop("version")
        if version != (current.version if current else 0):
            raise Conflict("Rate bounds changed. Reload first.")
        row, _ = RatePolicy.objects.update_or_create(
            property_id=property_id, defaults={**values, "version": version + 1}
        )
        log(request.user, member.property, "rate_policy.updated", row.pk)
        return Response(PolicyInput(row).data)


class RecommendationInput(serializers.Serializer):
    business_date = serializers.DateField()
    room_type = serializers.CharField(max_length=80)


class RecommendationOutput(RecommendationInput):
    id = serializers.IntegerField()
    snapshot = serializers.JSONField()
    suggested_rate = serializers.DecimalField(max_digits=10, decimal_places=2, allow_null=True)
    rationale = serializers.CharField()
    confidence = serializers.CharField()
    status = serializers.CharField()
    created_at = serializers.DateTimeField()
    reviewed_at = serializers.DateTimeField(allow_null=True)
    review_note = serializers.CharField()


def recommend(policy, record):
    if not policy:
        return None, "Configure GM rate bounds before making a recommendation.", "none"
    if not record or record.source.source_time < timezone.now() - timedelta(hours=policy.max_age_hours):
        return None, "Required rate observations are missing or stale.", "none"
    row = record.payload
    if row["currency"] != policy.currency:
        return None, "Observation currency does not match the rate bounds.", "none"
    current, comparable = Decimal(row["current_bar"]), Decimal(row["comparable_rate"])
    if current <= 0 or comparable <= 0:
        return None, "A positive BAR and comparable rate are required.", "none"
    occupancy = Decimal(row["occupancy"])
    adjustment = (
        Decimal("1.05")
        if occupancy >= 80 and row["pickup"] > 0
        else Decimal("0.95")
        if occupancy < 40 and row["pace"] < 0
        else Decimal("1")
    )
    baseline = (current + comparable) / 2 * adjustment
    rate = min(policy.maximum, max(policy.minimum, baseline)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    rationale = f"Mean of BAR {current} and comparable {comparable}; multiplier {adjustment} from occupancy/pickup/pace; bounded to {policy.minimum}–{policy.maximum}. Review room, tax and cancellation comparability. Events are contextual, not an automatic uplift. No rate is published."
    return rate, rationale, "low"


class RecommendationListView(ListAPIView):
    serializer_class = RecommendationOutput

    def get_queryset(self):
        membership_for(self.request.user, self.kwargs["property_id"], "manage_team")
        return Recommendation.objects.filter(property_id=self.kwargs["property_id"]).order_by("-id")

    @extend_schema(request=RecommendationInput, responses={201: RecommendationOutput})
    @transaction.atomic
    def post(self, request, property_id):
        member = membership_for(request.user, property_id, "manage_team")
        data = RecommendationInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        record = (
            MetricRecord.objects.select_related("source")
            .filter(
                property_id=property_id,
                dataset="rates",
                business_date=values["business_date"],
                dimension=values["room_type"],
            )
            .first()
        )
        policy = RatePolicy.objects.filter(property_id=property_id).first()
        rate, rationale, confidence = recommend(policy, record)
        snapshot = {
            "observation": record.payload if record else None,
            "source_id": record.source_id if record else None,
            "source_time": record.source.source_time.isoformat() if record else None,
            "policy": dict(PolicyInput(policy).data) if policy else None,
        }
        row = Recommendation.objects.create(
            property=member.property,
            **values,
            snapshot=snapshot,
            suggested_rate=rate,
            rationale=rationale,
            confidence=confidence,
            status="suppressed" if rate is None else "review",
        )
        log(request.user, member.property, "recommendation.created", row.pk)
        return Response(RecommendationOutput(row).data, status=201)


class RecommendationReviewInput(serializers.Serializer):
    action = serializers.ChoiceField(choices=["approve", "reject"])
    note = serializers.CharField(max_length=2000)


class RecommendationReviewView(APIView):
    @extend_schema(request=RecommendationReviewInput, responses=RecommendationOutput)
    @transaction.atomic
    def post(self, request, property_id, pk):
        member = membership_for(request.user, property_id, "manage_team")
        row = get_object_or_404(Recommendation.objects.select_for_update(), property_id=property_id, pk=pk)
        data = RecommendationReviewInput(data=request.data)
        data.is_valid(raise_exception=True)
        if row.status != "review":
            raise Conflict("Only pending recommendations can be reviewed.")
        record = (
            MetricRecord.objects.select_related("source")
            .filter(property_id=property_id, dataset="rates", business_date=row.business_date, dimension=row.room_type)
            .first()
        )
        policy = RatePolicy.objects.filter(property_id=property_id).first()
        rate, _, _ = recommend(policy, record)
        if data.validated_data["action"] == "approve" and (
            rate is None
            or record.source_id != row.snapshot["source_id"]
            or policy.version != row.snapshot["policy"]["version"]
        ):
            raise Conflict("Inputs changed or expired. Generate a new recommendation.")
        row.status = "approved_review_only" if data.validated_data["action"] == "approve" else "rejected"
        row.reviewed_by, row.reviewed_at, row.review_note = request.user, timezone.now(), data.validated_data["note"]
        row.save()
        log(request.user, member.property, "recommendation.reviewed", row.pk)
        return Response(RecommendationOutput(row).data)


class MetricOutput(serializers.Serializer):
    id = serializers.IntegerField()
    dataset = serializers.CharField()
    business_date = serializers.DateField()
    dimension = serializers.CharField()
    payload = serializers.JSONField()
    source_id = serializers.IntegerField()
    source_time = serializers.DateTimeField(source="source.source_time")
    source_reference = serializers.CharField(source="source.source_reference")


class MetricListView(ListAPIView):
    serializer_class = MetricOutput

    def get_queryset(self):
        membership_for(self.request.user, self.kwargs["property_id"], "manage_team")
        dataset = self.request.query_params.get("dataset", "performance")
        from .imports import DATASETS

        if dataset not in DATASETS:
            raise ValidationError("Unknown dataset.")
        rows = MetricRecord.objects.filter(property_id=self.kwargs["property_id"], dataset=dataset).select_related(
            "source"
        )
        for field, lookup in [("start", "business_date__gte"), ("end", "business_date__lte")]:
            if field in self.request.query_params:
                value = serializers.DateField().run_validation(self.request.query_params[field])
                rows = rows.filter(**{lookup: value})
        return rows.order_by("business_date", "dimension")
