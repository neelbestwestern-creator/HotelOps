"""Property Playbook with immutable courses and individual, auditable acknowledgments."""

from zoneinfo import ZoneInfo
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.generics import ListAPIView, RetrieveAPIView
from rest_framework.response import Response
from rest_framework.views import APIView
from core.models import Membership
from core.permissions import membership_for
from core.team import Conflict, log
from .collaboration import lock_member
from .workspace import fingerprint
from .models import TrainingCourse, TrainingAssignment


class Lesson(serializers.Serializer):
    title_en = serializers.CharField(max_length=200)
    title_es = serializers.CharField(max_length=200)
    body_en = serializers.CharField(max_length=10000)
    body_es = serializers.CharField(max_length=10000)
    minutes = serializers.IntegerField(min_value=1, max_value=120)


class CourseInput(serializers.Serializer):
    title_en = serializers.CharField(max_length=200)
    title_es = serializers.CharField(max_length=200)
    lessons = Lesson(many=True, min_length=1, max_length=30)
    idempotency_key = serializers.UUIDField()


class CourseOutput(serializers.ModelSerializer):
    lessons = Lesson(many=True)

    class Meta:
        model = TrainingCourse
        fields = ["id", "title_en", "title_es", "lessons", "archived", "created_at"]


class CourseSummary(serializers.ModelSerializer):
    lesson_count = serializers.SerializerMethodField()
    minutes = serializers.SerializerMethodField()

    def get_lesson_count(self, row) -> int:
        return len(row.lessons)

    def get_minutes(self, row) -> int:
        return sum(lesson["minutes"] for lesson in row.lessons)

    class Meta:
        model = TrainingCourse
        fields = ["id", "title_en", "title_es", "lesson_count", "minutes", "archived", "created_at"]


class CourseDetailView(RetrieveAPIView):
    serializer_class = CourseOutput

    def get_queryset(self):
        member = membership_for(self.request.user, self.kwargs["property_id"])
        # Archived published content remains available for existing learning/history.
        return TrainingCourse.objects.filter(property=member.property)


class CourseListView(ListAPIView):
    serializer_class = CourseSummary

    def get_queryset(self):
        member = membership_for(self.request.user, self.kwargs["property_id"])
        return TrainingCourse.objects.filter(property=member.property, archived=False).order_by("-pk")

    @extend_schema(request=CourseInput, responses={201: CourseOutput})
    @transaction.atomic
    def post(self, request, property_id):
        member = membership_for(request.user, property_id)
        if member.role != "gm":
            raise PermissionDenied("Only the GM publishes courses.")
        data = CourseInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        lock_member(member)
        # Property lock protects retries by different GMs with the same request key.
        type(member.property).objects.select_for_update().get(pk=property_id)
        digest = fingerprint(values)
        row = TrainingCourse.objects.filter(property=member.property, idempotency_key=values["idempotency_key"]).first()
        if row:
            if row.fingerprint != digest:
                raise Conflict("This request key was already used for another course.")
            return Response(CourseOutput(row).data)
        row = TrainingCourse.objects.create(
            property=member.property, created_by=request.user, fingerprint=digest, **values
        )
        log(request.user, member.property, "training.published", row.pk)
        return Response(CourseOutput(row).data, status=201)


class ArchiveCourseView(APIView):
    @extend_schema(request=None, responses=CourseOutput)
    @transaction.atomic
    def post(self, request, property_id, pk):
        member = membership_for(request.user, property_id)
        if member.role != "gm":
            raise PermissionDenied("Only the GM archives courses.")
        row = get_object_or_404(TrainingCourse.objects.select_for_update(), pk=pk, property=member.property)
        if not row.archived:
            row.archived = True
            row.save(update_fields=["archived"])
            log(request.user, member.property, "training.archived", row.pk)
        return Response(CourseOutput(row).data)


def training_rows(member):
    rows = TrainingAssignment.objects.filter(course__property=member.property).select_related("course", "assignee")
    if member.role == "gm":
        return rows
    scope = Q(assignee=member.user)
    if member.role == "supervisor":
        # Current membership, not stale assignment department, governs supervisor access.
        people = Membership.objects.filter(property=member.property, is_active=True, department=member.department)
        scope |= Q(assignee_id__in=people.values("user_id"))
    return rows.filter(scope)


class TrainingOutput(serializers.ModelSerializer):
    course = CourseSummary()
    assignee_id = serializers.IntegerField()
    assignee_name = serializers.CharField(source="assignee.username")
    status = serializers.SerializerMethodField()
    progress = serializers.SerializerMethodField()

    def get_status(self, row) -> str:
        if row.completed_at:
            return "complete"
        today = timezone.localdate(timezone=ZoneInfo("America/Los_Angeles"))
        return "overdue" if row.due_date < today else "assigned"

    def get_progress(self, row) -> int:
        return round(100 * len(row.acknowledged) / len(row.course.lessons))

    class Meta:
        model = TrainingAssignment
        fields = [
            "id",
            "course",
            "assignee_id",
            "assignee_name",
            "due_date",
            "acknowledged",
            "completed_at",
            "status",
            "progress",
        ]


class AssignTraining(serializers.Serializer):
    course_id = serializers.IntegerField(min_value=1)
    assignee_id = serializers.IntegerField(min_value=1)
    due_date = serializers.DateField()


class TrainingQuery(serializers.Serializer):
    mine = serializers.BooleanField(default=False)
    status = serializers.ChoiceField(choices=["all", "assigned", "overdue", "complete"], default="all")


def filtered_training(request, property_id):
    member = membership_for(request.user, property_id)
    data = TrainingQuery(data=request.query_params)
    data.is_valid(raise_exception=True)
    rows = training_rows(member)
    if data.validated_data["mine"]:
        rows = rows.filter(assignee=request.user)
    status = data.validated_data["status"]
    today = timezone.localdate(timezone=ZoneInfo("America/Los_Angeles"))
    if status == "complete":
        rows = rows.filter(completed_at__isnull=False)
    elif status == "overdue":
        rows = rows.filter(completed_at=None, due_date__lt=today)
    elif status == "assigned":
        rows = rows.filter(completed_at=None, due_date__gte=today)
    return rows


class TrainingListView(ListAPIView):
    serializer_class = TrainingOutput

    def get_queryset(self):
        return filtered_training(self.request, self.kwargs["property_id"]).order_by("due_date", "pk")

    @extend_schema(parameters=[TrainingQuery])
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(request=AssignTraining, responses={201: TrainingOutput})
    @transaction.atomic
    def post(self, request, property_id):
        member = membership_for(request.user, property_id)
        if member.role not in ["gm", "supervisor"]:
            raise PermissionDenied("A supervisor or GM assigns training.")
        data = AssignTraining(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        person = get_object_or_404(
            Membership.objects.select_for_update(),
            property=member.property,
            user_id=values["assignee_id"],
            is_active=True,
            user__is_active=True,
        )
        if member.role == "supervisor" and person.department != member.department:
            raise PermissionDenied("Assign training only within your department.")
        course = get_object_or_404(TrainingCourse, property=member.property, pk=values["course_id"])
        row = TrainingAssignment.objects.filter(course=course, assignee=person.user).first()
        if row:
            if row.due_date != values["due_date"]:
                raise Conflict("This person already has this course with another due date.")
            return Response(TrainingOutput(row).data)
        # The course lock serializes archive versus new assignments.
        course = TrainingCourse.objects.select_for_update().get(pk=course.pk)
        if course.archived:
            raise Conflict("Archived courses cannot receive new assignments.")
        row = TrainingAssignment.objects.create(
            course=course, assignee=person.user, assigned_by=request.user, due_date=values["due_date"]
        )
        log(request.user, member.property, "training.assigned", row.pk)
        return Response(TrainingOutput(row).data, status=201)


class AcknowledgeLesson(serializers.Serializer):
    lesson = serializers.IntegerField(min_value=0, max_value=29)
    acknowledge = serializers.BooleanField()

    def validate_acknowledge(self, value):
        if not value:
            raise serializers.ValidationError("Confirm that you read and understood this lesson.")
        return value


class AcknowledgeView(APIView):
    @extend_schema(request=AcknowledgeLesson, responses=TrainingOutput)
    @transaction.atomic
    def post(self, request, property_id, pk):
        member = membership_for(request.user, property_id)
        row = get_object_or_404(
            TrainingAssignment.objects.select_for_update(),
            pk=pk,
            course__property=member.property,
            assignee=request.user,
        )
        data = AcknowledgeLesson(data=request.data)
        data.is_valid(raise_exception=True)
        index = data.validated_data["lesson"]
        if index >= len(row.course.lessons):
            raise serializers.ValidationError("This lesson does not exist.")
        key = str(index)
        if key not in row.acknowledged:
            now = timezone.now()
            row.acknowledged[key] = now.isoformat()
            if len(row.acknowledged) == len(row.course.lessons):
                row.completed_at = now
            row.save(update_fields=["acknowledged", "completed_at"])
            log(request.user, member.property, "training.lesson_acknowledged", f"{row.pk}:{index}")
        return Response(TrainingOutput(row).data)
