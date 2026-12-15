from datetime import timedelta
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.generics import ListAPIView
from rest_framework.response import Response
from rest_framework.views import APIView
from core.models import Membership
from core.permissions import membership_for
from core.team import Conflict, log
from .models import Room, RoomJob, RoomInspection, WorkItem, WorkLog
from .checklists import EvidenceOutput


def supervisor(member, department):
    return member.role == "gm" or (member.role == "supervisor" and member.department == department)


def require_supervisor(user, prop, department):
    member = membership_for(user, prop)
    if not supervisor(member, department):
        raise PermissionDenied("A supervisor for this department or the GM is required.")
    return member


class RoomInput(serializers.Serializer):
    number = serializers.CharField(max_length=20)
    room_type = serializers.CharField(max_length=80)
    floor = serializers.CharField(max_length=20, allow_blank=True, default="")


class RoomOutput(RoomInput):
    id = serializers.IntegerField()
    out_of_order = serializers.BooleanField()
    readiness = serializers.CharField()
    version = serializers.IntegerField()


class RoomListView(ListAPIView):
    serializer_class = RoomOutput

    def get_queryset(self):
        membership_for(self.request.user, self.kwargs["property_id"])
        return Room.objects.filter(property_id=self.kwargs["property_id"]).order_by("number")

    @extend_schema(request=RoomInput, responses={201: RoomOutput})
    def post(self, request, property_id):
        member = membership_for(request.user, property_id, "manage_team")
        data = RoomInput(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            with transaction.atomic():
                room = Room.objects.create(property=member.property, **data.validated_data)
                log(request.user, member.property, "room.created", room.pk)
        except IntegrityError as exc:
            raise ValidationError("That room number already exists.") from exc
        return Response(RoomOutput(room).data, status=201)


class RoomUpdate(RoomInput):
    version = serializers.IntegerField(min_value=1)
    out_of_order = serializers.BooleanField()


class RoomDetailView(APIView):
    @extend_schema(request=RoomUpdate, responses=RoomOutput)
    @transaction.atomic
    def patch(self, request, property_id, pk):
        membership_for(request.user, property_id, "manage_team")
        room = get_object_or_404(Room.objects.select_for_update(), pk=pk, property_id=property_id)
        data = RoomUpdate(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        if room.version != values.pop("version"):
            raise Conflict("This room changed. Reload before saving.")
        if Room.objects.filter(property_id=property_id, number=values["number"]).exclude(pk=pk).exists():
            raise ValidationError("Room number already exists.")
        for key, value in values.items():
            setattr(room, key, value)
        room.version += 1
        room.save()
        log(request.user, room.property, "room.updated", room.pk)
        return Response(RoomOutput(room).data)


class RoomJobInput(serializers.Serializer):
    room_id = serializers.IntegerField(allow_null=True)
    assignee_id = serializers.IntegerField()
    business_date = serializers.DateField()
    kind = serializers.ChoiceField(choices=["checkout", "stayover", "cart"])
    service_requested = serializers.BooleanField(default=False)
    idempotency_key = serializers.UUIDField()


class InspectionOutput(serializers.Serializer):
    id = serializers.IntegerField()
    passed = serializers.BooleanField()
    note = serializers.CharField()
    inspector_name = serializers.CharField(source="inspector.username")
    created_at = serializers.DateTimeField()


class RoomJobOutput(serializers.Serializer):
    id = serializers.IntegerField()
    room_id = serializers.IntegerField(allow_null=True)
    room_number = serializers.CharField(source="room.number", allow_null=True, default=None)
    assignee_id = serializers.IntegerField()
    assignee_name = serializers.CharField(source="assignee.username")
    business_date = serializers.DateField()
    kind = serializers.CharField()
    status = serializers.CharField()
    planned_minutes = serializers.IntegerField()
    service_requested = serializers.BooleanField()
    version = serializers.IntegerField()
    started_at = serializers.DateTimeField(allow_null=True)
    completed_at = serializers.DateTimeField(allow_null=True)
    inspections = InspectionOutput(many=True)


class RoomJobListView(ListAPIView):
    serializer_class = RoomJobOutput

    def get_queryset(self):
        member = membership_for(self.request.user, self.kwargs["property_id"])
        rows = (
            RoomJob.objects.filter(property_id=self.kwargs["property_id"])
            .select_related("room", "assignee")
            .prefetch_related("inspections__inspector")
            .order_by("-business_date", "id")
        )
        return rows if supervisor(member, "housekeeping") else rows.filter(assignee=self.request.user)

    @extend_schema(request=RoomJobInput, responses={201: RoomJobOutput})
    def post(self, request, property_id):
        member = require_supervisor(request.user, property_id, "housekeeping")
        data = RoomJobInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        target = get_object_or_404(
            Membership, property_id=property_id, user_id=values["assignee_id"], is_active=True, user__is_active=True
        )
        if target.department != "housekeeping" and target.role != "gm":
            raise ValidationError("Assign housekeeping work to housekeeping staff.")
        room = get_object_or_404(Room, pk=values["room_id"], property_id=property_id) if values["room_id"] else None
        if values["kind"] == "cart" and room:
            raise ValidationError("Cart restocking is not a room service assignment. Leave room empty.")
        if values["kind"] != "cart" and not room:
            raise ValidationError("A room is required for cleaning work.")
        if values["kind"] == "stayover" and not values["service_requested"]:
            raise ValidationError("Stayover service must be requested.")
        if room and room.out_of_order:
            raise ValidationError("Resolve the room’s out-of-order status first.")
        try:
            with transaction.atomic():
                if room:
                    room = Room.objects.select_for_update().get(pk=room.pk)
                previous = RoomJob.objects.filter(
                    property_id=property_id, idempotency_key=values["idempotency_key"]
                ).first()
                if previous:
                    if any(
                        getattr(previous, field) != values[field]
                        for field in ["room_id", "assignee_id", "business_date", "kind", "service_requested"]
                    ):
                        raise Conflict("This request key was used for a different assignment.")
                    return Response(RoomJobOutput(previous).data)
                job = RoomJob.objects.create(
                    property=member.property,
                    planned_minutes={"checkout": 30, "stayover": 15, "cart": 10}[values["kind"]],
                    **values,
                )
                if room:
                    room.readiness = "dirty"
                    room.version += 1
                    room.save()
                log(request.user, member.property, "housekeeping.assigned", job.pk)
        except IntegrityError as exc:
            raise Conflict("This room already has an assignment for that date.") from exc
        return Response(RoomJobOutput(job).data, status=201)


class RoomJobActionInput(serializers.Serializer):
    version = serializers.IntegerField(min_value=1)
    action = serializers.ChoiceField(choices=["start", "complete", "pass", "reclean"])
    guest_absent = serializers.BooleanField(default=False)
    policy_acknowledged = serializers.BooleanField(default=False)
    note = serializers.CharField(max_length=2000, allow_blank=True, default="")


class RoomJobActionView(APIView):
    @extend_schema(request=RoomJobActionInput, responses=RoomJobOutput)
    @transaction.atomic
    def post(self, request, property_id, pk):
        member = membership_for(request.user, property_id)
        current = get_object_or_404(RoomJob, pk=pk, property_id=property_id)
        room = Room.objects.select_for_update().get(pk=current.room_id) if current.room_id else None
        job = RoomJob.objects.select_for_update().get(pk=current.pk)
        data = RoomJobActionInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        if job.version != values["version"]:
            raise Conflict("This assignment changed. Reload first.")
        action = values["action"]
        if action in ["start", "complete"] and job.assignee_id != request.user.pk:
            raise PermissionDenied("Only the assigned employee can record this work.")
        if action in ["pass", "reclean"] and (
            not supervisor(member, "housekeeping") or (job.assignee_id == request.user.pk and member.role != "gm")
        ):
            raise PermissionDenied("An authorized inspector is required.")
        if action == "start" and job.status in ["assigned", "reclean"]:
            if not values["policy_acknowledged"] or (room and not values["guest_absent"]):
                raise ValidationError("Confirm the guest is absent and no personal belongings will be handled.")
            if room and room.out_of_order:
                raise Conflict("This room is out of order.")
            job.status = "in_progress"
            job.started_at = timezone.now()
            if room:
                room.readiness = "in_progress"
        elif action == "complete" and job.status == "in_progress":
            job.status = "inspection"
            job.completed_at = timezone.now()
            if room:
                room.readiness = "inspection"
        elif action in ["pass", "reclean"] and job.status == "inspection":
            if not values["note"].strip():
                raise ValidationError("Record inspection findings.")
            if action == "pass" and room and room.out_of_order:
                raise Conflict("An out-of-order room cannot be marked ready.")
            RoomInspection.objects.create(job=job, inspector=request.user, passed=action == "pass", note=values["note"])
            job.status = "complete" if action == "pass" else "reclean"
            if room:
                room.readiness = "ready" if action == "pass" else "dirty"
        else:
            raise Conflict("This assignment is not awaiting that action.")
        job.version += 1
        job.save()
        if room:
            room.version += 1
            room.save()
        log(request.user, member.property, f"housekeeping.{action}", job.pk)
        return Response(RoomJobOutput(job).data)


class WorkInput(serializers.Serializer):
    kind = serializers.ChoiceField(choices=["maintenance", "compliance", "service_recovery"])
    department = serializers.ChoiceField(choices=Membership._meta.get_field("department").choices)
    title = serializers.CharField(max_length=200)
    description = serializers.CharField(max_length=10000)
    room_id = serializers.IntegerField(allow_null=True, default=None)
    equipment = serializers.CharField(max_length=200, allow_blank=True, default="")
    priority = serializers.ChoiceField(choices=["low", "normal", "urgent"], default="normal")
    assignee_id = serializers.IntegerField(allow_null=True, default=None)
    due_date = serializers.DateField()
    recurrence_days = serializers.IntegerField(min_value=1, max_value=3650, allow_null=True, default=None)


class WorkLogOutput(serializers.Serializer):
    id = serializers.IntegerField()
    action = serializers.CharField()
    actor_name = serializers.CharField(source="actor.username")
    note = serializers.CharField()
    created_at = serializers.DateTimeField()


class WorkOutput(WorkInput):
    evidence = EvidenceOutput(many=True)
    assignee_name = serializers.CharField(source="assignee.username", allow_null=True, default=None)
    id = serializers.IntegerField()
    status = serializers.CharField()
    version = serializers.IntegerField()
    cost = serializers.DecimalField(max_digits=12, decimal_places=2)
    reported_by_id = serializers.IntegerField()
    history = WorkLogOutput(many=True)


def work_rows(member):
    rows = (
        WorkItem.objects.filter(property=member.property)
        .prefetch_related("history__actor", "evidence")
        .order_by("due_date", "-id")
    )
    if member.role == "gm":
        return rows
    own = Q(reported_by=member.user) | Q(assignee=member.user)
    if member.role == "supervisor":
        own |= Q(department=member.department)
    return rows.filter(own)


class WorkListView(ListAPIView):
    serializer_class = WorkOutput

    def get_queryset(self):
        member = membership_for(self.request.user, self.kwargs["property_id"])
        rows = work_rows(member)
        for field in ["kind", "status"]:
            if self.request.query_params.get(field):
                rows = rows.filter(**{field: self.request.query_params[field]})
        return rows

    @extend_schema(request=WorkInput, responses={201: WorkOutput})
    def post(self, request, property_id):
        member = membership_for(request.user, property_id)
        data = WorkInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        if values["room_id"]:
            get_object_or_404(Room, pk=values["room_id"], property_id=property_id)
        if values["kind"] == "maintenance" and values["department"] != "maintenance":
            raise ValidationError("Maintenance work belongs to the maintenance department.")
        if values["assignee_id"] or values["recurrence_days"]:
            if not supervisor(member, values["department"]):
                raise PermissionDenied("Only a department supervisor or GM can assign or schedule recurring work.")
        if values["assignee_id"]:
            target = get_object_or_404(
                Membership, property_id=property_id, user_id=values["assignee_id"], is_active=True, user__is_active=True
            )
            if target.department != values["department"] and target.role != "gm":
                raise ValidationError("The assignee must belong to the work’s department.")
        with transaction.atomic():
            work = WorkItem.objects.create(property=member.property, reported_by=request.user, **values)
            WorkLog.objects.create(work=work, actor=request.user, action="created")
            log(request.user, member.property, "work.created", work.pk)
        return Response(WorkOutput(work).data, status=201)


class WorkActionInput(serializers.Serializer):
    version = serializers.IntegerField(min_value=1)
    action = serializers.ChoiceField(choices=["assign", "start", "complete", "verify", "return", "cancel", "note"])
    note = serializers.CharField(max_length=5000)
    assignee_id = serializers.IntegerField(allow_null=True, default=None)
    cost = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=0, required=False)


class WorkActionView(APIView):
    @extend_schema(request=WorkActionInput, responses=WorkOutput)
    @transaction.atomic
    def post(self, request, property_id, pk):
        member = membership_for(request.user, property_id)
        accessible = get_object_or_404(work_rows(member), pk=pk)
        work = WorkItem.objects.select_for_update().get(pk=accessible.pk)
        data = WorkActionInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        if work.version != values["version"]:
            raise Conflict("This work item changed. Reload first.")
        action = values["action"]
        manager = supervisor(member, work.department)
        if action in ["assign", "verify", "return", "cancel"] and not manager:
            raise PermissionDenied()
        if action == "verify" and work.assignee_id == request.user.pk and member.role != "gm":
            raise PermissionDenied("A different supervisor must verify your work.")
        if action in ["start", "complete"] and work.assignee_id != request.user.pk and not manager:
            raise PermissionDenied()
        if work.status in ["closed", "cancelled"]:
            raise Conflict("Closed items cannot be changed. Create a follow-up item.")
        if action == "assign":
            target = get_object_or_404(
                Membership, property_id=property_id, user_id=values["assignee_id"], is_active=True, user__is_active=True
            )
            if target.department != work.department and target.role != "gm":
                raise ValidationError("Choose an employee from this department.")
            work.assignee = target.user
        elif action == "start" and work.status == "open":
            work.status = "in_progress"
        elif action == "complete" and work.status == "in_progress":
            work.status = "verification"
            if "cost" in values:
                work.cost = values["cost"]
        elif action == "verify" and work.status == "verification":
            work.status = "closed"
            if work.recurrence_days:
                WorkItem.objects.get_or_create(
                    previous_occurrence=work,
                    defaults={
                        "property": work.property,
                        "kind": work.kind,
                        "department": work.department,
                        "title": work.title,
                        "description": work.description,
                        "room": work.room,
                        "equipment": work.equipment,
                        "priority": work.priority,
                        "assignee": work.assignee
                        if work.assignee
                        and Membership.objects.filter(
                            user=work.assignee, property=work.property, is_active=True, user__is_active=True
                        ).exists()
                        else None,
                        "reported_by": request.user,
                        "due_date": timezone.localdate() + timedelta(days=work.recurrence_days),
                        "recurrence_days": work.recurrence_days,
                    },
                )
        elif action == "return" and work.status == "verification":
            work.status = "in_progress"
        elif action == "cancel":
            work.status = "cancelled"
        elif action != "note":
            raise Conflict("This item is not awaiting that action.")
        work.version += 1
        work.save()
        WorkLog.objects.create(work=work, actor=request.user, action=action, note=values["note"])
        log(request.user, member.property, f"work.{action}", work.pk)
        return Response(WorkOutput(work).data)
