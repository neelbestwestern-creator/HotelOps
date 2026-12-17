"""Native property calendar and document library; no external account required."""

import hashlib
import json
from datetime import timedelta
from zoneinfo import ZoneInfo
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.generics import ListAPIView
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView
from core.models import Membership
from core.permissions import membership_for
from core.team import Conflict, log
from .models import CalendarEntry, LibraryFolder, LibraryDocument
from .collaboration import lock_member
from .evidence import save_document
from .checklists import EvidenceOutput

PACIFIC = ZoneInfo("America/Los_Angeles")


def fingerprint(values):
    return hashlib.sha256(json.dumps(values, sort_keys=True, default=str).encode()).hexdigest()


def calendar_editor(member, department):
    if member.role != "gm" and not (member.role == "supervisor" and member.department == department):
        raise PermissionDenied("A department supervisor or GM manages calendar events.")


class CalendarInput(serializers.Serializer):
    title = serializers.CharField(max_length=200)
    description = serializers.CharField(max_length=4000, allow_blank=True, default="")
    location = serializers.CharField(max_length=200, allow_blank=True, default="")
    department = serializers.ChoiceField(choices=Membership._meta.get_field("department").choices)
    starts_at = serializers.DateTimeField(default_timezone=PACIFIC)
    ends_at = serializers.DateTimeField(default_timezone=PACIFIC)
    idempotency_key = serializers.UUIDField()

    def validate(self, values):
        duration = values["ends_at"] - values["starts_at"]
        if duration <= timedelta(0) or duration > timedelta(days=31):
            raise ValidationError("The end must follow the start, within 31 days.")
        return values


class CalendarUpdate(CalendarInput):
    idempotency_key = None
    version = serializers.IntegerField(min_value=1)
    cancelled = serializers.BooleanField(default=False)


class CalendarOutput(serializers.ModelSerializer):
    version = serializers.IntegerField(read_only=True, min_value=1, max_value=2147483647)
    created_by_name = serializers.CharField(source="created_by.username")

    class Meta:
        model = CalendarEntry
        fields = [
            "id",
            "title",
            "description",
            "location",
            "department",
            "starts_at",
            "ends_at",
            "cancelled",
            "version",
            "created_by_name",
        ]


class CalendarRange(serializers.Serializer):
    start = serializers.DateTimeField(default_timezone=PACIFIC, required=False)
    end = serializers.DateTimeField(default_timezone=PACIFIC, required=False)

    def validate(self, values):
        start = values.get("start", timezone.now())
        end = values.get("end", start + timedelta(days=31))
        if end <= start or end - start > timedelta(days=93):
            raise ValidationError("Choose a date range of up to 93 days.")
        return {"start": start, "end": end}


class CalendarListView(ListAPIView):
    serializer_class = CalendarOutput

    @extend_schema(parameters=[CalendarRange])
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    def get_queryset(self):
        member = membership_for(self.request.user, self.kwargs["property_id"])
        query = CalendarRange(data=self.request.query_params)
        query.is_valid(raise_exception=True)
        dates = query.validated_data
        return (
            CalendarEntry.objects.filter(
                property=member.property, starts_at__lt=dates["end"], ends_at__gt=dates["start"]
            )
            .select_related("created_by")
            .order_by("starts_at", "pk")
        )

    @extend_schema(request=CalendarInput, responses={201: CalendarOutput})
    @transaction.atomic
    def post(self, request, property_id):
        member = membership_for(request.user, property_id)
        data = CalendarInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        calendar_editor(member, values["department"])
        lock_member(member)
        digest = fingerprint(values)
        row = CalendarEntry.objects.filter(
            property=member.property, created_by=request.user, idempotency_key=values["idempotency_key"]
        ).first()
        if row:
            if row.fingerprint != digest:
                raise Conflict("This request key was used for another event.")
            return Response(CalendarOutput(row).data)
        row = CalendarEntry.objects.create(
            property=member.property, created_by=request.user, fingerprint=digest, **values
        )
        log(request.user, member.property, "calendar.created", row.pk)
        return Response(CalendarOutput(row).data, status=201)


class CalendarDetailView(APIView):
    @extend_schema(request=CalendarUpdate, responses=CalendarOutput)
    @transaction.atomic
    def put(self, request, property_id, pk):
        member = membership_for(request.user, property_id)
        row = get_object_or_404(CalendarEntry.objects.select_for_update(), property=member.property, pk=pk)
        calendar_editor(member, row.department)
        data = CalendarUpdate(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        calendar_editor(member, values["department"])
        if row.version != values.pop("version"):
            raise Conflict("This event changed. Reload before saving.")
        for key, value in values.items():
            setattr(row, key, value)
        row.version += 1
        row.save()
        log(request.user, member.property, "calendar.updated", row.pk)
        return Response(CalendarOutput(row).data)


def folder_rows(member):
    rows = LibraryFolder.objects.filter(property=member.property).order_by("name", "pk")
    return rows if member.role == "gm" else rows.filter(visibility="staff")


def library_rows(member):
    return (
        LibraryDocument.objects.filter(property=member.property, folder__in=folder_rows(member), archived=False)
        .select_related("folder", "evidence", "uploaded_by")
        .order_by("-created_at", "-pk")
    )


class FolderInput(serializers.Serializer):
    name = serializers.CharField(max_length=100)
    visibility = serializers.ChoiceField(choices=["staff", "management"])


class FolderOutput(FolderInput):
    id = serializers.IntegerField()


class FolderListView(ListAPIView):
    serializer_class = FolderOutput

    def get_queryset(self):
        return folder_rows(membership_for(self.request.user, self.kwargs["property_id"]))

    @extend_schema(request=FolderInput, responses={201: FolderOutput})
    @transaction.atomic
    def post(self, request, property_id):
        member = membership_for(request.user, property_id, "manage_team")
        data = FolderInput(data=request.data)
        data.is_valid(raise_exception=True)
        type(member.property).objects.select_for_update().get(pk=property_id)
        if LibraryFolder.objects.filter(property=member.property, name__iexact=data.validated_data["name"]).exists():
            raise Conflict("A folder with this name already exists.")
        row = LibraryFolder.objects.create(property=member.property, **data.validated_data)
        log(request.user, member.property, "library.folder_created", row.pk)
        return Response(FolderOutput(row).data, status=201)


class LibraryInput(serializers.Serializer):
    title = serializers.CharField(max_length=200)
    description = serializers.CharField(max_length=1000, allow_blank=True, default="")
    folder_id = serializers.IntegerField(min_value=1)
    file = serializers.FileField()
    idempotency_key = serializers.UUIDField()


class LibraryOutput(serializers.ModelSerializer):
    version = serializers.IntegerField(read_only=True, min_value=1, max_value=2147483647)
    folder_name = serializers.CharField(source="folder.name")
    uploaded_by_name = serializers.CharField(source="uploaded_by.username")
    evidence = EvidenceOutput(read_only=True)

    class Meta:
        model = LibraryDocument
        fields = [
            "id",
            "title",
            "description",
            "folder_id",
            "folder_name",
            "uploaded_by_name",
            "evidence",
            "version",
            "created_at",
        ]


class LibraryListView(ListAPIView):
    serializer_class = LibraryOutput
    parser_classes = [MultiPartParser]

    def get_queryset(self):
        member = membership_for(self.request.user, self.kwargs["property_id"])
        rows = library_rows(member)
        folder = self.request.query_params.get("folder")
        if folder:
            field = serializers.IntegerField(min_value=1)
            rows = rows.filter(folder_id=field.run_validation(folder))
        search = self.request.query_params.get("search", "").strip()
        if len(search) > 200:
            raise ValidationError("Search must be 200 characters or fewer.")
        return rows.filter(title__icontains=search) if search else rows

    @extend_schema(request=LibraryInput, responses={201: LibraryOutput})
    @transaction.atomic
    def post(self, request, property_id):
        member = membership_for(request.user, property_id)
        if member.role == "employee":
            raise PermissionDenied("A supervisor or GM adds shared documents.")
        data = LibraryInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = dict(data.validated_data)
        get_object_or_404(folder_rows(member), pk=values["folder_id"])
        file = values.pop("file")
        if file.size > 10 * 1024 * 1024:
            raise ValidationError("Documents must be no larger than 10 MB.")
        digest = fingerprint({**values, "content": hashlib.sha256(file.read()).hexdigest()})
        file.seek(0)
        lock_member(member)
        previous = LibraryDocument.objects.filter(
            property=member.property, uploaded_by=request.user, idempotency_key=values["idempotency_key"]
        ).first()
        if previous:
            if previous.fingerprint != digest:
                raise Conflict("This request key was used for a different document.")
            get_object_or_404(library_rows(member), pk=previous.pk)
            return Response(LibraryOutput(previous).data)
        evidence = save_document(file, request.user, member.property)
        row = LibraryDocument.objects.create(
            property=member.property, uploaded_by=request.user, evidence=evidence, fingerprint=digest, **values
        )
        log(request.user, member.property, "library.uploaded", row.pk)
        return Response(LibraryOutput(row).data, status=201)


class LibraryArchiveInput(serializers.Serializer):
    version = serializers.IntegerField(min_value=1)
    reason = serializers.CharField(max_length=1000)


class LibraryArchiveView(APIView):
    @extend_schema(request=LibraryArchiveInput, responses={204: None})
    @transaction.atomic
    def post(self, request, property_id, pk):
        member = membership_for(request.user, property_id, "manage_team")
        row = get_object_or_404(LibraryDocument.objects.select_for_update(), property=member.property, pk=pk)
        data = LibraryArchiveInput(data=request.data)
        data.is_valid(raise_exception=True)
        if row.version != data.validated_data["version"] or row.archived:
            raise Conflict("This document changed. Reload first.")
        row.archived = True
        row.archive_reason = data.validated_data["reason"]
        row.version += 1
        row.save(update_fields=["archived", "version", "archive_reason"])
        log(request.user, member.property, "library.archived", row.pk)
        return Response(status=204)
