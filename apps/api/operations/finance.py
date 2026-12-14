from django.db import transaction
from decimal import Decimal
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.generics import ListAPIView
from rest_framework.response import Response
from rest_framework.views import APIView
from core.permissions import membership_for
from core.team import Conflict, log
from .models import Expense, ExpenseRevision, PaymentException
from .checklists import EvidenceOutput


def finance_manager(member):
    return member.role == "gm" or (member.role == "supervisor" and member.department == "accounting")


def expense_rows(member):
    rows = (
        Expense.objects.filter(property=member.property)
        .prefetch_related("evidence", "revisions__actor")
        .order_by("-business_date", "-id")
    )
    return rows if finance_manager(member) else rows.filter(submitted_by=member.user)


class ExpenseInput(serializers.Serializer):
    business_date = serializers.DateField()
    description = serializers.CharField(max_length=500)
    category = serializers.CharField(max_length=100)
    gl_code = serializers.CharField(max_length=50, allow_blank=True, default="")
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))
    currency = serializers.RegexField(r"^[A-Z]{3}$", default="USD")


class ExpenseRevisionOutput(serializers.Serializer):
    id = serializers.IntegerField()
    action = serializers.CharField()
    note = serializers.CharField()
    snapshot = serializers.JSONField()
    actor_name = serializers.CharField(source="actor.username")
    created_at = serializers.DateTimeField()


class ExpenseOutput(ExpenseInput):
    id = serializers.IntegerField()
    status = serializers.CharField()
    version = serializers.IntegerField()
    external_reference = serializers.CharField()
    submitted_by_id = serializers.IntegerField()
    evidence = EvidenceOutput(many=True)
    revisions = ExpenseRevisionOutput(many=True)


class ExpenseListView(ListAPIView):
    serializer_class = ExpenseOutput

    def get_queryset(self):
        return expense_rows(membership_for(self.request.user, self.kwargs["property_id"]))

    @extend_schema(request=ExpenseInput, responses={201: ExpenseOutput})
    def post(self, request, property_id):
        member = membership_for(request.user, property_id)
        data = ExpenseInput(data=request.data)
        data.is_valid(raise_exception=True)
        with transaction.atomic():
            expense = Expense.objects.create(property=member.property, submitted_by=request.user, **data.validated_data)
            log(request.user, member.property, "expense.created", expense.pk)
        return Response(ExpenseOutput(expense).data, status=201)


class ExpenseUpdate(ExpenseInput):
    version = serializers.IntegerField(min_value=1)


class ExpenseDetailView(APIView):
    @extend_schema(request=ExpenseUpdate, responses=ExpenseOutput)
    @transaction.atomic
    def patch(self, request, property_id, pk):
        member = membership_for(request.user, property_id)
        get_object_or_404(expense_rows(member), pk=pk)
        expense = Expense.objects.select_for_update().get(pk=pk)
        if expense.submitted_by_id != request.user.pk:
            raise PermissionDenied("Only the submitting employee can change expense details.")
        data = ExpenseUpdate(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        if expense.version != values.pop("version") or expense.status not in ["draft", "rejected"]:
            raise Conflict("Only an editable expense at the current version can be changed.")
        for key, value in values.items():
            setattr(expense, key, value)
        expense.version += 1
        expense.save()
        log(request.user, member.property, "expense.updated", expense.pk)
        return Response(ExpenseOutput(expense).data)


class ExpenseActionInput(serializers.Serializer):
    version = serializers.IntegerField(min_value=1)
    action = serializers.ChoiceField(choices=["submit", "review", "approve", "reject", "reconcile"])
    note = serializers.CharField(max_length=2000, allow_blank=True, default="")
    reference = serializers.CharField(max_length=200, allow_blank=True, default="")


class ExpenseActionView(APIView):
    @extend_schema(request=ExpenseActionInput, responses=ExpenseOutput)
    @transaction.atomic
    def post(self, request, property_id, pk):
        member = membership_for(request.user, property_id)
        get_object_or_404(expense_rows(member), pk=pk)
        expense = Expense.objects.select_for_update().get(pk=pk)
        data = ExpenseActionInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        if expense.version != values["version"]:
            raise Conflict("This expense changed. Reload first.")
        action = values["action"]
        if action == "submit":
            if expense.submitted_by_id != request.user.pk:
                raise PermissionDenied()
            if expense.status not in ["draft", "rejected"] or not expense.evidence.exists():
                raise Conflict("Add a receipt to an editable expense before submission.")
            expense.status = "submitted"
        elif action in ["approve", "reconcile"] and member.role != "gm":
            raise PermissionDenied("Final approval and reconciliation require the GM.")
        elif not finance_manager(member):
            raise PermissionDenied()
        elif action in ["approve", "review", "reject"] and expense.status in ["submitted", "reviewed"]:
            if action == "reject" and not values["note"].strip():
                raise Conflict("Explain why the expense needs correction.")
            expense.status = {"approve": "approved", "review": "reviewed", "reject": "rejected"}[action]
            if action == "approve":
                expense.approved_by = request.user
        elif action == "reconcile" and expense.status == "approved" and values["reference"].strip():
            expense.external_reference = values["reference"]
            expense.status = "reconciled"
        else:
            raise Conflict("This expense is not awaiting that action or a reference is missing.")
        expense.version += 1
        expense.save()
        snapshot = dict(ExpenseInput(expense).data)
        snapshot["evidence"] = [str(value) for value in expense.evidence.values_list("pk", flat=True)]
        ExpenseRevision.objects.create(
            expense=expense, actor=request.user, action=action, note=values["note"], snapshot=snapshot
        )
        log(request.user, member.property, f"expense.{action}", expense.pk)
        return Response(ExpenseOutput(expense).data)


def payment_member(user, prop):
    member = membership_for(user, prop)
    if member.role != "gm" and member.department not in ["front_desk", "night_audit", "accounting"]:
        raise PermissionDenied()
    return member


class PaymentInput(serializers.Serializer):
    kind = serializers.ChoiceField(
        choices=[
            "declined_authorization",
            "missing_authorization",
            "balance",
            "duplicate_charge",
            "refund",
            "direct_bill",
            "clc",
        ]
    )
    reference = serializers.CharField(max_length=100)
    last_four = serializers.RegexField(r"^\d{4}$", allow_blank=True, default="")
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=0)
    currency = serializers.RegexField(r"^[A-Z]{3}$", default="USD")
    notes = serializers.CharField(max_length=2000)


class PaymentOutput(PaymentInput):
    id = serializers.IntegerField()
    status = serializers.CharField()
    resolution = serializers.CharField()
    version = serializers.IntegerField()


class PaymentListView(ListAPIView):
    serializer_class = PaymentOutput

    def get_queryset(self):
        member = payment_member(self.request.user, self.kwargs["property_id"])
        return PaymentException.objects.filter(property=member.property).order_by("-id")

    @extend_schema(request=PaymentInput, responses={201: PaymentOutput})
    def post(self, request, property_id):
        member = payment_member(request.user, property_id)
        data = PaymentInput(data=request.data)
        data.is_valid(raise_exception=True)
        with transaction.atomic():
            row = PaymentException.objects.create(
                property=member.property, reported_by=request.user, **data.validated_data
            )
            log(request.user, member.property, "payment_exception.created", row.pk)
        return Response(PaymentOutput(row).data, status=201)


class PaymentResolveInput(serializers.Serializer):
    version = serializers.IntegerField(min_value=1)
    resolution = serializers.CharField(max_length=2000)


class PaymentResolveView(APIView):
    @extend_schema(request=PaymentResolveInput, responses=PaymentOutput)
    @transaction.atomic
    def post(self, request, property_id, pk):
        member = payment_member(request.user, property_id)
        if member.role not in ["gm", "supervisor"]:
            raise PermissionDenied("A supervisor must verify the resolution.")
        row = get_object_or_404(PaymentException.objects.select_for_update(), pk=pk, property_id=property_id)
        data = PaymentResolveInput(data=request.data)
        data.is_valid(raise_exception=True)
        if row.version != data.validated_data["version"] or row.status == "resolved":
            raise Conflict("This exception changed or is already resolved.")
        row.resolution = data.validated_data["resolution"]
        row.status = "resolved"
        row.version += 1
        row.save()
        log(request.user, member.property, "payment_exception.resolved", row.pk)
        return Response(PaymentOutput(row).data)
