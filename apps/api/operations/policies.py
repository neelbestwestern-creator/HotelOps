"""Source-backed property rules. Records never calculate or post tax charges."""

from django.db import transaction
from django.db.models import OuterRef, Subquery
from django.utils import timezone
from drf_spectacular.utils import extend_schema, OpenApiParameter
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.generics import ListAPIView
from rest_framework.response import Response
from core.permissions import membership_for
from core.team import Conflict, log
from .models import PropertyRule


class RuleInput(serializers.Serializer):
    key = serializers.RegexField(r"^[A-Z][A-Z0-9_]{0,79}$")
    effective_from = serializers.DateField()
    version = serializers.IntegerField(min_value=0)
    title = serializers.CharField(max_length=160)
    unit = serializers.ChoiceField(choices=["percent", "fixed", "policy"])
    value = serializers.DecimalField(max_digits=12, decimal_places=4, min_value=0, allow_null=True)
    currency = serializers.RegexField(r"^(?:[A-Z]{3})?$", allow_blank=True, default="")
    applicability = serializers.CharField(max_length=3000)
    source_url = serializers.URLField(max_length=1000)
    verified_at = serializers.DateTimeField()
    change_reason = serializers.CharField(max_length=1000)

    def validate(self, values):
        if not values["source_url"].startswith("https://") or values["verified_at"] > timezone.now():
            raise ValidationError("Provide an HTTPS source and a verification time that is not in the future.")
        unit, value = values["unit"], values["value"]
        if unit == "policy" and value is not None:
            raise ValidationError("Text policies must not imply a numeric charge.")
        if unit != "policy" and value is None:
            raise ValidationError("A verified numeric value is required.")
        if unit == "percent" and value > 100:
            raise ValidationError("Percentage must be between zero and 100.")
        if (unit == "fixed") != bool(values["currency"]):
            raise ValidationError("Currency is required only for fixed monetary amounts.")
        return values


class RuleOutput(RuleInput):
    id = serializers.IntegerField()
    created_at = serializers.DateTimeField()


class RuleListView(ListAPIView):
    serializer_class = RuleOutput

    @extend_schema(
        parameters=[
            OpenApiParameter(
                "effective_on", str, description="Business date YYYY-MM-DD. Omit for immutable revision history."
            )
        ]
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    def get_queryset(self):
        prop = self.kwargs["property_id"]
        membership_for(self.request.user, prop)
        rows = PropertyRule.objects.filter(property_id=prop)
        selected = self.request.query_params.get("effective_on")
        if selected:
            day = serializers.DateField().run_validation(selected)
            latest = rows.filter(key=OuterRef("key"), effective_from__lte=day).order_by("-effective_from", "-version")
            rows = rows.filter(pk=Subquery(latest.values("pk")[:1]))
        return rows.order_by("key", "-effective_from", "-version")

    @extend_schema(request=RuleInput, responses={201: RuleOutput})
    @transaction.atomic
    def post(self, request, property_id):
        member = membership_for(request.user, property_id, "manage_team")
        type(member.property).objects.select_for_update().get(pk=property_id)
        data = RuleInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        expected = values.pop("version")
        current = (
            PropertyRule.objects.filter(
                property_id=property_id, key=values["key"], effective_from=values["effective_from"]
            )
            .order_by("-version")
            .first()
        )
        if expected != (current.version if current else 0):
            raise Conflict("This effective-date rule changed. Review its latest revision first.")
        row = PropertyRule.objects.create(
            property_id=property_id, created_by=request.user, version=expected + 1, **values
        )
        log(request.user, member.property, "property_rule.recorded", row.pk)
        return Response(RuleOutput(row).data, status=201)
