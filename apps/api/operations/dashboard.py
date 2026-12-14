from datetime import timedelta
from django.db import transaction
from django.db.models import Count
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.exceptions import APIException
from rest_framework.generics import ListAPIView
from rest_framework.response import Response
from rest_framework.views import APIView
from core.models import Membership
from core.permissions import membership_for
from core.team import Conflict, log
from .models import (
    Assignment,
    ChargebackCase,
    InventoryCount,
    JobRun,
    LinenCount,
    LinenStock,
    MetricRecord,
    Notification,
    Room,
    WorkItem,
)
from .reports import metrics


class DashboardOutput(serializers.Serializer):
    properties = serializers.JSONField()


class DashboardView(APIView):
    @extend_schema(responses=DashboardOutput)
    def get(self, request, property_id):
        member = membership_for(request.user, property_id, "manage_team")
        members = Membership.objects.filter(
            user=request.user, is_active=True, role="gm", property__company=member.property.company
        ).select_related("property")
        output = []
        today = timezone.localdate()
        sunday = today - timedelta(days=(today.weekday() + 1) % 7)
        if today.weekday() == 6:
            sunday -= timedelta(days=7)
        for membership in members:
            prop = membership.property
            assignments = Assignment.objects.filter(property=prop)
            latest = (
                MetricRecord.objects.filter(property=prop, dataset="performance")
                .select_related("source")
                .order_by("-business_date")
                .first()
            )
            output.append(
                {
                    "id": str(prop.pk),
                    "code": prop.code,
                    "name": prop.name,
                    "overdue_checklists": assignments.filter(
                        due_at__lt=timezone.now(), status__in=["draft", "returned"]
                    ).count(),
                    "today_assigned": assignments.filter(business_date=today).count(),
                    "awaiting_review": assignments.filter(status__in=["submitted", "reviewed"]).count(),
                    "room_readiness": {
                        row["readiness"]: row["count"]
                        for row in Room.objects.filter(property=prop).values("readiness").annotate(count=Count("id"))
                    },
                    "overdue_work": WorkItem.objects.filter(property=prop, due_date__lt=today)
                    .exclude(status__in=["closed", "cancelled"])
                    .count(),
                    "chargebacks_due": ChargebackCase.objects.filter(
                        property=prop, deadline__lte=timezone.now() + timedelta(days=3), status__in=["open", "approved"]
                    ).count(),
                    "inventory_business_date": sunday.isoformat(),
                    "inventory_missing": not InventoryCount.objects.filter(
                        property=prop, business_date=sunday
                    ).exists(),
                    "latest_performance_date": latest.business_date.isoformat() if latest else None,
                    "latest_metrics": metrics([latest.payload]) if latest else None,
                    "currency": latest.payload["currency"] if latest else None,
                    "performance_missing_or_stale": latest is None or latest.business_date < today - timedelta(days=1),
                    "failed_jobs": JobRun.objects.filter(
                        property=prop, status__in=["failed", "dead_letter", "blocked"]
                    ).count(),
                }
            )
        return Response({"properties": output})


class NotificationOutput(serializers.Serializer):
    id = serializers.IntegerField()
    kind = serializers.CharField()
    target = serializers.CharField()
    message = serializers.CharField()
    created_at = serializers.DateTimeField()
    read_at = serializers.DateTimeField(allow_null=True)


class NotificationListView(ListAPIView):
    serializer_class = NotificationOutput

    def get_queryset(self):
        membership_for(self.request.user, self.kwargs["property_id"])
        return Notification.objects.filter(property_id=self.kwargs["property_id"], user=self.request.user).order_by(
            "-id"
        )


class NotificationReadView(APIView):
    @extend_schema(request=None, responses=NotificationOutput)
    def post(self, request, property_id, pk):
        membership_for(request.user, property_id)
        row = get_object_or_404(Notification, property_id=property_id, user=request.user, pk=pk)
        if not row.read_at:
            row.read_at = timezone.now()
            row.save(update_fields=["read_at"])
        return Response(NotificationOutput(row).data)


class JobOutput(serializers.Serializer):
    id = serializers.IntegerField()
    kind = serializers.CharField()
    business_date = serializers.DateField()
    status = serializers.CharField()
    attempts = serializers.IntegerField()
    detail = serializers.CharField()
    updated_at = serializers.DateTimeField()


class JobListView(ListAPIView):
    serializer_class = JobOutput

    def get_queryset(self):
        membership_for(self.request.user, self.kwargs["property_id"], "manage_team")
        return JobRun.objects.filter(property_id=self.kwargs["property_id"]).order_by("-business_date", "id")


class JobRetryView(APIView):
    @extend_schema(request=None, responses={202: JobOutput})
    def post(self, request, property_id, pk):
        member = membership_for(request.user, property_id, "manage_team")
        with transaction.atomic():
            job = get_object_or_404(JobRun.objects.select_for_update(), pk=pk, property_id=property_id)
            if job.status not in ["failed", "blocked", "dead_letter"]:
                raise Conflict("This job is not awaiting a retry.")
            job.status = "pending"
            job.attempts = 0
            job.save()
        from .tasks import run_job

        try:
            run_job.delay(job.pk)
        except Exception as exc:
            job.status = "failed"
            job.detail = "Queue unavailable. No worker execution was confirmed."
            job.save()
            error = APIException("The worker queue is unavailable; retry later.")
            error.status_code = 503
            raise error from exc
        log(request.user, member.property, "job.retry_requested", job.pk)
        return Response(JobOutput(job).data, status=202)


def linen_member(user, property_id):
    member = membership_for(user, property_id)
    if member.role != "gm" and member.department not in ["housekeeping", "laundry"]:
        raise PermissionDenied()
    return member


class LinenInput(serializers.Serializer):
    name = serializers.CharField(max_length=100)
    location = serializers.CharField(max_length=100)
    par = serializers.IntegerField(min_value=0, max_value=1000000)


class LinenCountInput(serializers.Serializer):
    version = serializers.IntegerField(min_value=1)
    clean = serializers.IntegerField(min_value=0, max_value=1000000)
    soiled = serializers.IntegerField(min_value=0, max_value=1000000)
    damaged = serializers.IntegerField(min_value=0, max_value=1000000)
    note = serializers.CharField(max_length=1000)


class LinenHistoryOutput(serializers.Serializer):
    id = serializers.IntegerField()
    actor_name = serializers.CharField(source="actor.username")
    clean = serializers.IntegerField()
    soiled = serializers.IntegerField()
    damaged = serializers.IntegerField()
    note = serializers.CharField()
    created_at = serializers.DateTimeField()


class LinenOutput(LinenInput):
    id = serializers.IntegerField()
    version = serializers.IntegerField()
    clean = serializers.IntegerField()
    soiled = serializers.IntegerField()
    damaged = serializers.IntegerField()
    counts = LinenHistoryOutput(many=True)


class LinenListView(ListAPIView):
    serializer_class = LinenOutput

    def get_queryset(self):
        member = linen_member(self.request.user, self.kwargs["property_id"])
        return (
            LinenStock.objects.filter(property=member.property)
            .prefetch_related("counts__actor")
            .order_by("location", "name")
        )

    @extend_schema(request=LinenInput, responses={201: LinenOutput})
    @transaction.atomic
    def post(self, request, property_id):
        member = linen_member(request.user, property_id)
        if member.role not in ["gm", "supervisor"]:
            raise PermissionDenied()
        type(member.property).objects.select_for_update().get(pk=property_id)
        data = LinenInput(data=request.data)
        data.is_valid(raise_exception=True)
        if LinenStock.objects.filter(
            property_id=property_id, name=data.validated_data["name"], location=data.validated_data["location"]
        ).exists():
            raise Conflict("This item already exists at that location.")
        row = LinenStock.objects.create(property=member.property, **data.validated_data)
        log(request.user, member.property, "linen.created", row.pk)
        return Response(LinenOutput(row).data, status=201)


class LinenCountView(APIView):
    @extend_schema(request=LinenCountInput, responses=LinenOutput)
    @transaction.atomic
    def post(self, request, property_id, pk):
        member = linen_member(request.user, property_id)
        row = get_object_or_404(LinenStock.objects.select_for_update(), property=member.property, pk=pk)
        data = LinenCountInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        if values.pop("version") != row.version:
            raise Conflict("A newer count exists. Reload first.")
        LinenCount.objects.create(stock=row, actor=request.user, **values)
        for key in ["clean", "soiled", "damaged"]:
            setattr(row, key, values[key])
        row.version += 1
        row.save()
        log(request.user, member.property, "linen.counted", row.pk)
        return Response(LinenOutput(row).data)
