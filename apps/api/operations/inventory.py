import hashlib
import json
from django.db import transaction, IntegrityError
from django.db.models import F, Sum
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.generics import ListAPIView
from rest_framework.response import Response
from rest_framework.views import APIView
from core.models import Property
from core.permissions import membership_for
from core.team import Conflict, log
from .models import InventorySKU, InventoryCount, PurchaseDraft, PurchaseLine, Receipt
from .exports import table_export


def inventory_member(user, prop):
    member = membership_for(user, prop)
    if member.role != "gm" and member.department not in ["front_desk", "night_audit"]:
        raise PermissionDenied("Market inventory is assigned to front desk and night audit.")
    return member


class SKUInput(serializers.Serializer):
    code = serializers.CharField(max_length=80)
    name = serializers.CharField(max_length=200)
    vendor = serializers.CharField(max_length=200, allow_blank=True, default="")
    target = serializers.IntegerField(min_value=0, max_value=1_000_000)
    pack_size = serializers.IntegerField(min_value=1, max_value=10000)
    round_to_pack = serializers.BooleanField(default=True)
    unit_cost = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=0)
    active = serializers.BooleanField(default=True)


class SKUOutput(SKUInput):
    id = serializers.IntegerField(read_only=True)
    version = serializers.IntegerField(read_only=True)


class SKUUpdate(SKUInput):
    version = serializers.IntegerField(min_value=1)


class SKUListView(ListAPIView):
    serializer_class = SKUOutput

    def get_queryset(self):
        member = inventory_member(self.request.user, self.kwargs["property_id"])
        rows = InventorySKU.objects.filter(property_id=self.kwargs["property_id"]).order_by("name")
        return rows if member.role == "gm" else rows.filter(active=True)

    @extend_schema(request=SKUInput, responses={201: SKUOutput})
    def post(self, request, property_id):
        member = membership_for(request.user, property_id, "manage_team")
        data = SKUInput(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            with transaction.atomic():
                Property.objects.select_for_update().get(pk=property_id)
                sku = InventorySKU.objects.create(property=member.property, **data.validated_data)
                log(request.user, member.property, "inventory.sku_created", sku.pk)
        except IntegrityError as exc:
            raise ValidationError("SKU code already exists for this property.") from exc
        return Response(SKUOutput(sku).data, status=201)


class SKUDetailView(APIView):
    @extend_schema(request=SKUUpdate, responses=SKUOutput)
    @transaction.atomic
    def patch(self, request, property_id, pk):
        membership_for(request.user, property_id, "manage_team")
        Property.objects.select_for_update().get(pk=property_id)
        sku = get_object_or_404(InventorySKU.objects.select_for_update(), pk=pk, property_id=property_id)
        data = SKUUpdate(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        if sku.version != values.pop("version"):
            raise Conflict("This SKU changed. Reload before saving.")
        if InventorySKU.objects.filter(property_id=property_id, code=values["code"]).exclude(pk=pk).exists():
            raise ValidationError("SKU code already exists.")
        for key, value in values.items():
            setattr(sku, key, value)
        sku.version += 1
        sku.save()
        log(request.user, sku.property, "inventory.sku_updated", sku.pk)
        return Response(SKUOutput(sku).data)


def suggested_units(target, sellable, inbound, pack_size, round_to_pack):
    units = max(0, target - sellable - inbound)
    return ((units + pack_size - 1) // pack_size) * pack_size if round_to_pack else units


class CountLineInput(serializers.Serializer):
    sku_id = serializers.IntegerField()
    sellable = serializers.IntegerField(min_value=0, max_value=1_000_000, required=False)
    shelf_sellable = serializers.IntegerField(min_value=0, max_value=1_000_000, required=False)
    storage_sellable = serializers.IntegerField(min_value=0, max_value=1_000_000, required=False)
    expired = serializers.IntegerField(min_value=0, max_value=1_000_000, required=False)
    damaged = serializers.IntegerField(min_value=0, max_value=1_000_000, required=False)

    def validate(self, values):
        detailed = {"shelf_sellable", "storage_sellable", "expired", "damaged"}
        if detailed.intersection(values):
            if not detailed.issubset(values):
                raise ValidationError("Enter all four stock counts, including explicit zeros.")
            total = values["shelf_sellable"] + values["storage_sellable"]
            if total > 1_000_000 or ("sellable" in values and values["sellable"] != total):
                raise ValidationError("Sellable total must equal shelf plus storage, excluding expired/damaged stock.")
            values["sellable"] = total
        elif "sellable" not in values:
            raise ValidationError("A count is required; missing stock is not zero.")
        return values


class CountInput(serializers.Serializer):
    business_date = serializers.DateField()
    idempotency_key = serializers.UUIDField()
    correction_reason = serializers.CharField(max_length=2000, allow_blank=True, default="")
    lines = CountLineInput(many=True, min_length=1, max_length=2000)


class CountOutput(serializers.Serializer):
    id = serializers.IntegerField()
    business_date = serializers.DateField()
    revision = serializers.IntegerField()
    snapshot = serializers.JSONField()
    created_at = serializers.DateTimeField()
    correction_reason = serializers.CharField()


class CountListView(ListAPIView):
    serializer_class = CountOutput

    def get_queryset(self):
        inventory_member(self.request.user, self.kwargs["property_id"])
        return InventoryCount.objects.filter(property_id=self.kwargs["property_id"]).order_by(
            "-business_date", "-revision"
        )

    @extend_schema(request=CountInput, responses={201: CountOutput})
    @transaction.atomic
    def post(self, request, property_id):
        member = inventory_member(request.user, property_id)
        Property.objects.select_for_update().get(pk=property_id)
        data = CountInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        day = values["business_date"]
        if day.weekday() != 6:
            raise ValidationError("Select the Sunday on which the night-audit shift starts.")
        fingerprint = hashlib.sha256(json.dumps(values, default=str, sort_keys=True).encode()).hexdigest()
        existing = InventoryCount.objects.filter(
            property_id=property_id, idempotency_key=values["idempotency_key"]
        ).first()
        if existing:
            if existing.fingerprint != fingerprint:
                raise Conflict("This request key was already used for a different count.")
            return Response(CountOutput(existing).data)
        prior = InventoryCount.objects.filter(property_id=property_id, business_date=day).order_by("-revision").first()
        if prior and (member.role != "gm" or not values["correction_reason"].strip()):
            raise ValidationError("Only the GM can correct a submitted count, with a reason.")
        if PurchaseDraft.objects.filter(property_id=property_id, business_date=day).exclude(status="draft").exists():
            raise Conflict(
                "A purchase has already been approved for this count. Reconcile receiving before changing it."
            )
        skus = list(InventorySKU.objects.filter(property_id=property_id, active=True).order_by("pk"))
        submitted = {line["sku_id"]: line["sellable"] for line in values["lines"]}
        details = {line["sku_id"]: line for line in values["lines"]}
        if not skus or len(submitted) != len(values["lines"]) or set(submitted) != {sku.pk for sku in skus}:
            raise ValidationError("Count every active SKU exactly once. Missing counts are not zero.")
        inbound = dict(
            PurchaseLine.objects.filter(purchase__property_id=property_id, purchase__status="ordered")
            .filter(received_units__lt=F("ordered_units"))
            .values("sku_id")
            .annotate(units=Sum(F("ordered_units") - F("received_units")))
            .values_list("sku_id", "units")
        )
        snapshot = []
        for sku in skus:
            units = suggested_units(
                sku.target, submitted[sku.pk], inbound.get(sku.pk, 0), sku.pack_size, sku.round_to_pack
            )
            snapshot.append(
                {
                    "sku_id": sku.pk,
                    "code": sku.code,
                    "name": sku.name,
                    "vendor": sku.vendor,
                    "sellable": submitted[sku.pk],
                    **{
                        key: details[sku.pk].get(key)
                        for key in ["shelf_sellable", "storage_sellable", "expired", "damaged"]
                    },
                    "target": sku.target,
                    "inbound": inbound.get(sku.pk, 0),
                    "pack_size": sku.pack_size,
                    "units": units,
                    "unit_cost": str(sku.unit_cost),
                    "estimated_cost": str(sku.unit_cost * units),
                }
            )
        count = InventoryCount.objects.create(
            property=member.property,
            business_date=day,
            submitted_by=request.user,
            idempotency_key=values["idempotency_key"],
            fingerprint=fingerprint,
            revision=prior.revision + 1 if prior else 1,
            correction_reason=values["correction_reason"],
            snapshot=snapshot,
        )
        existing_draft = PurchaseDraft.objects.filter(property_id=property_id, business_date=day).first()
        if existing_draft:
            existing_draft.count = count
            existing_draft.snapshot = snapshot
            existing_draft.version += 1
            existing_draft.save()
        log(request.user, member.property, "inventory.count_submitted", count.pk)
        return Response(CountOutput(count).data, status=201)


@transaction.atomic
def create_purchase(count_id, actor=None):
    count = InventoryCount.objects.select_related("property").get(pk=count_id)
    Property.objects.select_for_update().get(pk=count.property_id)
    latest = (
        InventoryCount.objects.filter(property=count.property, business_date=count.business_date)
        .order_by("-revision")
        .first()
    )
    if latest.pk != count.pk:
        raise Conflict("Generate the purchase from the latest count revision.")
    purchase, created = PurchaseDraft.objects.get_or_create(
        property=count.property,
        business_date=count.business_date,
        defaults={"count": count, "snapshot": count.snapshot},
    )
    if created:
        log(actor, count.property, "inventory.purchase_drafted", purchase.pk)
    return purchase


class PurchaseLineOutput(serializers.Serializer):
    id = serializers.IntegerField()
    sku_id = serializers.IntegerField()
    name = serializers.CharField(source="sku.name")
    ordered_units = serializers.IntegerField()
    received_units = serializers.IntegerField()


class PurchaseOutput(serializers.Serializer):
    id = serializers.IntegerField()
    business_date = serializers.DateField()
    status = serializers.CharField()
    version = serializers.IntegerField()
    snapshot = serializers.JSONField()
    order_reference = serializers.CharField()
    lines = PurchaseLineOutput(many=True)


class PurchaseInput(serializers.Serializer):
    count_id = serializers.IntegerField()


class PurchaseListView(ListAPIView):
    serializer_class = PurchaseOutput

    def get_queryset(self):
        membership_for(self.request.user, self.kwargs["property_id"], "manage_team")
        return (
            PurchaseDraft.objects.filter(property_id=self.kwargs["property_id"])
            .prefetch_related("lines__sku")
            .order_by("-business_date")
        )

    @extend_schema(request=PurchaseInput, responses=PurchaseOutput)
    def post(self, request, property_id):
        membership_for(request.user, property_id, "manage_team")
        data = PurchaseInput(data=request.data)
        data.is_valid(raise_exception=True)
        count = get_object_or_404(InventoryCount, pk=data.validated_data["count_id"], property_id=property_id)
        return Response(PurchaseOutput(create_purchase(count.pk, request.user)).data)


class PurchaseActionInput(serializers.Serializer):
    version = serializers.IntegerField(min_value=1)
    action = serializers.ChoiceField(choices=["approve", "mark_ordered", "cancel"])
    reference = serializers.CharField(max_length=200, allow_blank=True, default="")


class PurchaseActionView(APIView):
    @extend_schema(request=PurchaseActionInput, responses=PurchaseOutput)
    @transaction.atomic
    def post(self, request, property_id, pk):
        membership_for(request.user, property_id, "manage_team")
        Property.objects.select_for_update().get(pk=property_id)
        purchase = get_object_or_404(PurchaseDraft.objects.select_for_update(), pk=pk, property_id=property_id)
        data = PurchaseActionInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        if purchase.version != values["version"]:
            raise Conflict("This purchase changed. Reload before saving.")
        if values["action"] == "approve" and purchase.status == "draft":
            purchase.status = "approved"
            purchase.approved_by = request.user
        elif values["action"] == "mark_ordered" and purchase.status == "approved":
            if not any(line["units"] for line in purchase.snapshot):
                raise ValidationError("No units are required. Cancel this draft with a no-order-needed reason.")
            if not values["reference"].strip():
                raise ValidationError("Enter the reference for the order you placed manually.")
            purchase.status = "ordered"
            purchase.order_reference = values["reference"]
            for line in purchase.snapshot:
                if line["units"]:
                    PurchaseLine.objects.create(purchase=purchase, sku_id=line["sku_id"], ordered_units=line["units"])
        elif values["action"] == "cancel" and purchase.status in ["draft", "approved"]:
            if not values["reference"].strip():
                raise ValidationError("Enter a cancellation reason.")
            purchase.status = "cancelled"
            purchase.order_reference = values["reference"]
        else:
            raise Conflict("This purchase is not awaiting that action.")
        purchase.version += 1
        purchase.save()
        log(request.user, purchase.property, f"inventory.purchase_{values['action']}", purchase.pk)
        return Response(PurchaseOutput(purchase).data)


class ReceiptInput(serializers.Serializer):
    line_id = serializers.IntegerField()
    units = serializers.IntegerField(min_value=1, max_value=1_000_000)
    discrepancy = serializers.CharField(max_length=2000, allow_blank=True, default="")
    idempotency_key = serializers.UUIDField()


class ReceiptView(APIView):
    @extend_schema(request=ReceiptInput, responses=PurchaseOutput)
    @transaction.atomic
    def post(self, request, property_id, pk):
        membership_for(request.user, property_id, "manage_team")
        Property.objects.select_for_update().get(pk=property_id)
        purchase = get_object_or_404(PurchaseDraft.objects.select_for_update(), pk=pk, property_id=property_id)
        data = ReceiptInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        line = get_object_or_404(PurchaseLine.objects.select_for_update(), purchase=purchase, pk=values["line_id"])
        existing = Receipt.objects.filter(line=line, idempotency_key=values["idempotency_key"]).first()
        if existing:
            if existing.units != values["units"] or existing.discrepancy != values["discrepancy"]:
                raise Conflict("This receipt key already belongs to a different request.")
            return Response(PurchaseOutput(purchase).data)
        if purchase.status != "ordered":
            raise Conflict("Only confirmed orders can be received.")
        if line.received_units + values["units"] > line.ordered_units and not values["discrepancy"].strip():
            raise ValidationError("Explain quantities above the expected order.")
        Receipt.objects.create(
            line=line,
            received_by=request.user,
            units=values["units"],
            discrepancy=values["discrepancy"],
            idempotency_key=values["idempotency_key"],
        )
        line.received_units += values["units"]
        line.save()
        if not purchase.lines.filter(received_units__lt=F("ordered_units")).exists():
            purchase.status = "received"
        purchase.version += 1
        purchase.save()
        log(request.user, purchase.property, "inventory.received", line.pk)
        return Response(PurchaseOutput(purchase).data)


class PurchaseExportView(APIView):
    @extend_schema(
        responses={
            (200, "application/pdf"): bytes,
            (200, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"): bytes,
        }
    )
    def get(self, request, property_id, pk, kind):
        membership_for(request.user, property_id, "manage_team")
        purchase = get_object_or_404(PurchaseDraft, pk=pk, property_id=property_id)
        if kind not in ["pdf", "xlsx"]:
            raise ValidationError("Choose PDF or XLSX.")
        rows = [
            [
                line["code"],
                line["name"],
                line["sellable"],
                line["target"],
                line["inbound"],
                line["units"],
                line["estimated_cost"],
                *[
                    line.get(key) if line.get(key) is not None else "Not recorded"
                    for key in ["shelf_sellable", "storage_sellable", "expired", "damaged"]
                ],
            ]
            for line in purchase.snapshot
        ]
        return table_export(
            f"{purchase.property.name} — Purchase {purchase.business_date} — {purchase.status}",
            [
                "SKU",
                "Product",
                "Sellable",
                "Target",
                "Inbound",
                "Order units",
                "Estimated cost",
                "Shelf",
                "Storage",
                "Expired",
                "Damaged",
            ],
            rows,
            kind,
            f"purchase-{purchase.pk}",
        )
