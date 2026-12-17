"""Property discussions and private time-off approvals. No external messaging."""

from decimal import Decimal
from django.db import transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.generics import ListAPIView
from rest_framework.response import Response
from rest_framework.views import APIView
from core.models import Membership
from core.permissions import membership_for
from core.team import Conflict, log
from .models import PropertyPost, LeaveRequest, LeaveDecision, Notification, WorkItem, WorkLog


def lock_member(member):
    # Serializes retries and overlapping requests for this user's property membership.
    Membership.objects.select_for_update().get(pk=member.pk)


class PostInput(serializers.Serializer):
    body = serializers.CharField(max_length=5000)
    parent_id = serializers.IntegerField(min_value=1, allow_null=True, default=None)
    idempotency_key = serializers.UUIDField()


class PostOutput(serializers.ModelSerializer):
    author_name = serializers.CharField(source="author.username", read_only=True)
    reply_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = PropertyPost
        fields = ["id", "author_name", "body", "parent_id", "work_id", "created_at", "reply_count"]


class PostListView(ListAPIView):
    serializer_class = PostOutput

    def get_queryset(self):
        member = membership_for(self.request.user, self.kwargs["property_id"])
        parent = self.request.query_params.get("parent")
        if parent:
            try:
                parent = int(parent)
            except ValueError:
                raise ValidationError("Invalid discussion ID.")
            get_object_or_404(PropertyPost, pk=parent, property=member.property, parent=None)
        return (
            PropertyPost.objects.filter(property=member.property, parent_id=parent or None)
            .select_related("author")
            .annotate(reply_count=Count("replies"))
            .order_by("-created_at", "-pk")
        )

    @extend_schema(request=PostInput, responses={201: PostOutput})
    @transaction.atomic
    def post(self, request, property_id):
        member = membership_for(request.user, property_id)
        data = PostInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        lock_member(member)
        previous = PropertyPost.objects.filter(
            property=member.property, author=request.user, idempotency_key=values["idempotency_key"]
        ).first()
        if previous:
            if previous.body != values["body"] or previous.parent_id != values["parent_id"]:
                raise Conflict("This request key was already used for another message.")
            return Response(PostOutput(previous).data)
        if values["parent_id"]:
            get_object_or_404(PropertyPost, pk=values["parent_id"], property=member.property, parent=None)
        post = PropertyPost.objects.create(property=member.property, author=request.user, **values)
        log(request.user, member.property, "discussion.created", post.pk)
        return Response(PostOutput(post).data, status=201)


class PostTaskInput(serializers.Serializer):
    title = serializers.CharField(max_length=200)
    department = serializers.ChoiceField(choices=Membership._meta.get_field("department").choices)
    due_date = serializers.DateField()


class PostTaskView(APIView):
    @extend_schema(request=PostTaskInput, responses=PostOutput)
    @transaction.atomic
    def post(self, request, property_id, pk):
        member = membership_for(request.user, property_id)
        data = PostTaskInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        if member.role != "gm" and not (member.role == "supervisor" and member.department == values["department"]):
            raise PermissionDenied("A department supervisor or GM creates follow-up tasks.")
        post = get_object_or_404(PropertyPost.objects.select_for_update(), property=member.property, pk=pk)
        if not post.work_id:
            post.work = WorkItem.objects.create(
                property=member.property,
                reported_by=request.user,
                kind="compliance",
                description=f"Discussion #{post.pk}, posted by {post.author.username}:\n{post.body}",
                **values,
            )
            WorkLog.objects.create(
                work=post.work, actor=request.user, action="created", note=f"From discussion #{post.pk}."
            )
            post.save(update_fields=["work"])
            log(request.user, member.property, "discussion.task_created", post.work_id)
        return Response(PostOutput(post).data)


def leave_rows(member):
    rows = (
        LeaveRequest.objects.filter(property=member.property)
        .select_related("requester")
        .prefetch_related("decisions__actor")
        .order_by("-created_at", "-pk")
    )
    if member.role == "gm":
        return rows
    scope = Q(requester=member.user)
    if member.role == "supervisor":
        scope |= Q(department=member.department)
    return rows.filter(scope)


class LeaveInput(serializers.Serializer):
    start_date = serializers.DateField()
    end_date = serializers.DateField()
    hours = serializers.DecimalField(
        max_digits=4, decimal_places=2, min_value=Decimal("0.25"), max_value=24, allow_null=True, default=None
    )
    reason = serializers.CharField(max_length=1000, allow_blank=True, default="")
    idempotency_key = serializers.UUIDField()

    def validate(self, attrs):
        days = (attrs["end_date"] - attrs["start_date"]).days
        if days < 0 or days > 365:
            raise ValidationError("Choose an end date on or after the start, within one year.")
        if attrs["hours"] is not None and days:
            raise ValidationError("An hourly request must be for a single day.")
        return attrs


class LeaveDecisionOutput(serializers.ModelSerializer):
    actor_name = serializers.CharField(source="actor.username")

    class Meta:
        model = LeaveDecision
        fields = ["action", "note", "actor_name", "created_at"]


class LeaveOutput(serializers.ModelSerializer):
    version = serializers.IntegerField(read_only=True, min_value=1, max_value=2147483647)
    requester_name = serializers.CharField(source="requester.username")
    decisions = LeaveDecisionOutput(many=True, read_only=True)

    class Meta:
        model = LeaveRequest
        fields = [
            "id",
            "requester_id",
            "requester_name",
            "department",
            "start_date",
            "end_date",
            "hours",
            "reason",
            "status",
            "version",
            "created_at",
            "decisions",
        ]


def notify_leave(row, user, key, message):
    Notification.objects.get_or_create(
        property=row.property,
        user=user,
        key=f"leave:{row.pk}:{key}",
        defaults={"kind": "leave", "target": str(row.pk), "message": message},
    )


class LeaveListView(ListAPIView):
    serializer_class = LeaveOutput

    def get_queryset(self):
        return leave_rows(membership_for(self.request.user, self.kwargs["property_id"]))

    @extend_schema(request=LeaveInput, responses={201: LeaveOutput})
    @transaction.atomic
    def post(self, request, property_id):
        member = membership_for(request.user, property_id)
        data = LeaveInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        lock_member(member)
        rows = LeaveRequest.objects.filter(property=member.property, requester=request.user)
        previous = rows.filter(idempotency_key=values["idempotency_key"]).first()
        if previous:
            if any(getattr(previous, key) != value for key, value in values.items()):
                raise Conflict("This request key was already used for another time-off request.")
            return Response(LeaveOutput(previous).data)
        if rows.filter(
            status__in=["pending", "reviewed", "approved"],
            start_date__lte=values["end_date"],
            end_date__gte=values["start_date"],
        ).exists():
            raise Conflict("An active request already covers these dates. Cancel it before replacing it.")
        row = LeaveRequest.objects.create(
            property=member.property, requester=request.user, department=member.department, **values
        )
        reviewers = (
            Membership.objects.filter(property=member.property, is_active=True, user__is_active=True)
            .filter(Q(role="gm") | Q(role="supervisor", department=member.department))
            .exclude(user=request.user)
            .select_related("user")
        )
        for reviewer in reviewers:
            notify_leave(row, reviewer.user, "requested", f"Time-off request #{row.pk} needs review.")
        log(request.user, member.property, "leave.requested", row.pk)
        return Response(LeaveOutput(row).data, status=201)


class LeaveActionInput(serializers.Serializer):
    action = serializers.ChoiceField(choices=["review", "approve", "decline", "cancel"])
    version = serializers.IntegerField(min_value=1)
    note = serializers.CharField(max_length=1000)


class LeaveActionView(APIView):
    @extend_schema(request=LeaveActionInput, responses=LeaveOutput)
    @transaction.atomic
    def post(self, request, property_id, pk):
        member = membership_for(request.user, property_id)
        accessible = get_object_or_404(leave_rows(member), pk=pk)
        row = LeaveRequest.objects.select_for_update().get(pk=accessible.pk)
        data = LeaveActionInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        if row.version != values["version"]:
            raise Conflict("This request changed. Reload before deciding.")
        action = values["action"]
        own = row.requester_id == request.user.pk
        if action == "cancel":
            if not (own or member.role == "gm") or (row.status == "approved" and member.role != "gm"):
                raise PermissionDenied("Ask the GM to cancel approved time off.")
        elif own or member.role == "employee" or (action != "review" and member.role != "gm"):
            raise PermissionDenied("Supervisors review; a different GM gives the final decision.")
        allowed = ["pending"] if action == "review" else ["pending", "reviewed"]
        if action == "cancel":
            allowed += ["approved"]
        if row.status not in allowed:
            raise Conflict("This action is not available for the current status.")
        row.status = {"review": "reviewed", "approve": "approved", "decline": "declined", "cancel": "cancelled"}[action]
        row.version += 1
        row.save(update_fields=["status", "version"])
        LeaveDecision.objects.create(request=row, actor=request.user, action=action, note=values["note"])
        log(request.user, member.property, f"leave.{action}", row.pk)
        notify_leave(row, row.requester, str(row.version), f"Time-off request #{row.pk}: {row.status}.")
        return Response(LeaveOutput(row).data)
