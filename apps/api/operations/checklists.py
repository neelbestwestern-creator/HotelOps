from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo
from django.db import transaction, IntegrityError
from django.db.models import Count
from django.http import FileResponse
from django.core.files.storage import default_storage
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
from .models import TemplateVersion, Assignment, Submission, Review, Handover, Evidence
from .evidence import save_photo


class ItemInput(serializers.Serializer):
    key = serializers.SlugField(max_length=80)
    label_en = serializers.CharField(max_length=500)
    label_es = serializers.CharField(max_length=500)
    section_en = serializers.CharField(max_length=100, allow_blank=True, default="")
    section_es = serializers.CharField(max_length=100, allow_blank=True, default="")
    photo_required = serializers.BooleanField(default=False)
    inventory_required = serializers.BooleanField(default=False)


class TemplateInput(serializers.Serializer):
    key = serializers.SlugField(max_length=80)
    version = serializers.IntegerField(min_value=1, max_value=2147483647)
    title_en = serializers.CharField(max_length=200)
    title_es = serializers.CharField(max_length=200)
    department = serializers.ChoiceField(choices=Membership._meta.get_field("department").choices)
    shift = serializers.ChoiceField(choices=["AM", "PM", "NA"])
    kind = serializers.ChoiceField(choices=["checklist", "quality_walk"], default="checklist")
    effective_from = serializers.DateField(required=False, allow_null=True, default=None)
    weekdays = serializers.ListField(
        child=serializers.IntegerField(min_value=0, max_value=6), min_length=1, max_length=7
    )
    items = ItemInput(many=True, min_length=1, max_length=100)

    def validate_items(self, items):
        if len({item["key"] for item in items}) != len(items):
            raise ValidationError("Item keys must be unique.")
        return items


class TemplateOutput(TemplateInput):
    id = serializers.IntegerField(read_only=True)
    published = serializers.BooleanField(read_only=True)


def can_review(member, assignment):
    return member.role == "gm" or (member.role == "supervisor" and member.department == assignment.template.department)


def assignment_for(user, prop_id, pk, lock=False):
    member = membership_for(user, prop_id)
    query = Assignment.objects.select_related("template", "property", "assignee")
    if lock:
        query = query.select_for_update(of=("self",))
    assignment = get_object_or_404(query, pk=pk, property_id=prop_id)
    if assignment.assignee_id != user.pk and not can_review(member, assignment):
        raise PermissionDenied()
    return member, assignment


class TemplateListView(ListAPIView):
    serializer_class = TemplateOutput

    def get_queryset(self):
        member = membership_for(self.request.user, self.kwargs["property_id"])
        rows = TemplateVersion.objects.filter(property_id=self.kwargs["property_id"]).order_by("key", "-version")
        if self.request.query_params.get("kind"):
            rows = rows.filter(kind=self.request.query_params["kind"])
        if member.role != "gm":
            rows = rows.filter(department=member.department, published=True)
        return rows

    @extend_schema(request=TemplateInput, responses={201: TemplateOutput})
    def post(self, request, property_id):
        member = membership_for(request.user, property_id, "manage_team")
        data = TemplateInput(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            with transaction.atomic():
                template = TemplateVersion.objects.create(property=member.property, **data.validated_data)
                log(request.user, member.property, "checklist.template_created", template.pk)
        except IntegrityError as exc:
            raise ValidationError("This template version already exists.") from exc
        return Response(TemplateOutput(template).data, status=201)


class TemplatePublishView(APIView):
    @extend_schema(request=None, responses=TemplateOutput)
    @transaction.atomic
    def post(self, request, property_id, pk):
        membership_for(request.user, property_id, "manage_team")
        template = get_object_or_404(TemplateVersion.objects.select_for_update(), pk=pk, property_id=property_id)
        if not template.published:
            from .reference import PENDING

            if template.title_es.startswith(PENDING) or any(
                item["label_es"].startswith(PENDING) for item in template.items
            ):
                raise ValidationError("Replace pending translations in a new version before publication.")
            template.published = True
            template.save()
            log(request.user, template.property, "checklist.template_published", template.pk)
        return Response(TemplateOutput(template).data)


class AssignmentInput(serializers.Serializer):
    template_id = serializers.IntegerField()
    assignee_id = serializers.IntegerField()
    business_date = serializers.DateField()


class FindingOutput(serializers.Serializer):
    item_key = serializers.CharField()
    work_id = serializers.IntegerField()
    status = serializers.CharField(source="work.status")


class AssignmentOutput(serializers.Serializer):
    id = serializers.IntegerField()
    template = TemplateOutput()
    assignee_id = serializers.IntegerField()
    assignee_name = serializers.CharField(source="assignee.username")
    business_date = serializers.DateField()
    due_at = serializers.DateTimeField()
    status = serializers.CharField()
    answers = serializers.JSONField()
    waivers = serializers.JSONField()
    quality_findings = FindingOutput(many=True, read_only=True)
    version = serializers.IntegerField()


class AssignmentListView(ListAPIView):
    serializer_class = AssignmentOutput

    def get_queryset(self):
        member = membership_for(self.request.user, self.kwargs["property_id"])
        rows = (
            Assignment.objects.filter(property_id=self.kwargs["property_id"])
            .select_related("template", "assignee")
            .prefetch_related("quality_findings__work")
            .order_by("-business_date", "-id")
        )
        if self.request.query_params.get("kind"):
            rows = rows.filter(template__kind=self.request.query_params["kind"])
        if member.role == "employee":
            rows = rows.filter(assignee=self.request.user)
        elif member.role == "supervisor":
            rows = rows.filter(template__department=member.department)
        return rows

    @extend_schema(request=AssignmentInput, responses={201: AssignmentOutput})
    def post(self, request, property_id):
        member = membership_for(request.user, property_id, "review_operations")
        data = AssignmentInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        template = get_object_or_404(TemplateVersion, pk=values["template_id"], property_id=property_id, published=True)
        if member.role != "gm" and member.department != template.department:
            raise PermissionDenied()
        target = get_object_or_404(
            Membership, property_id=property_id, user_id=values["assignee_id"], is_active=True, user__is_active=True
        )
        if target.department != template.department and target.role != "gm":
            raise ValidationError("Assign a checklist for this employee’s department.")
        day = values["business_date"]
        if template.effective_from and day < template.effective_from:
            raise ValidationError(
                {"business_date": f"This template applies to shifts starting on or after {template.effective_from}."}
            )
        if day.weekday() not in template.weekdays:
            raise ValidationError("This template does not apply to that shift-start weekday.")
        hour = {"AM": 7, "PM": 15, "NA": 23}[template.shift]
        # Local business date is explicit; due time is local wall time, including DST nights.
        due = datetime.combine(day, time(hour), ZoneInfo("America/Los_Angeles")) + timedelta(hours=8)
        with transaction.atomic():
            assignment, created = Assignment.objects.get_or_create(
                property=member.property,
                assignee=target.user,
                business_date=day,
                shift=template.shift,
                template_key=template.key,
                defaults={"template": template, "due_at": due},
            )
            if assignment.template_id != template.pk:
                raise Conflict("An assignment already exists using a different template version.")
            if created:
                log(request.user, member.property, "checklist.assigned", assignment.pk)
        return Response(AssignmentOutput(assignment).data, status=201 if created else 200)


class AnswerInput(serializers.Serializer):
    state = serializers.ChoiceField(choices=["done", "na", "exception"])
    reason = serializers.CharField(max_length=2000, allow_blank=True, default="")
    evidence_ids = serializers.ListField(child=serializers.UUIDField(), max_length=8, default=list)


class AnswersInput(serializers.Serializer):
    version = serializers.IntegerField(min_value=1)
    answers = serializers.DictField(child=AnswerInput())


class AssignmentDetailView(APIView):
    @extend_schema(responses=AssignmentOutput)
    def get(self, request, property_id, pk):
        _, assignment = assignment_for(request.user, property_id, pk)
        return Response(AssignmentOutput(assignment).data)

    @extend_schema(request=AnswersInput, responses=AssignmentOutput)
    @transaction.atomic
    def patch(self, request, property_id, pk):
        _, assignment = assignment_for(request.user, property_id, pk, True)
        if assignment.assignee_id != request.user.pk:
            raise PermissionDenied("Only the assigned employee can edit answers.")
        data = AnswersInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        if assignment.version != values["version"] or assignment.status not in ["draft", "returned"]:
            raise Conflict("This checklist changed or was submitted. Reload before editing.")
        keys = {item["key"] for item in assignment.template.items}
        for key, answer in values["answers"].items():
            if key not in keys:
                raise ValidationError("Unknown checklist item.")
            if answer["state"] in ["na", "exception"] and not answer["reason"].strip():
                raise ValidationError("N/A and exceptions require a reason.")
            ids = answer["evidence_ids"]
            if Evidence.objects.filter(pk__in=ids, assignment=assignment, item_key=key).count() != len(set(ids)):
                raise ValidationError("Evidence must belong to this checklist item.")
            answer["evidence_ids"] = [str(value) for value in ids]
            previous = assignment.answers.get(key, {})
            unchanged = all(previous.get(field) == answer.get(field) for field in ["state", "reason", "evidence_ids"])
            answer["completed_at"] = previous.get("completed_at") if unchanged else timezone.now().isoformat()
        assignment.answers.update(values["answers"])
        assignment.version += 1
        assignment.save()
        return Response(AssignmentOutput(assignment).data)


class SubmitInput(serializers.Serializer):
    version = serializers.IntegerField(min_value=1)
    idempotency_key = serializers.UUIDField()


class SubmissionOutput(serializers.Serializer):
    id = serializers.IntegerField()
    revision = serializers.IntegerField()
    snapshot = serializers.JSONField()
    submitted_at = serializers.DateTimeField()


class SubmitView(APIView):
    @extend_schema(request=SubmitInput, responses=SubmissionOutput)
    @transaction.atomic
    def post(self, request, property_id, pk):
        _, assignment = assignment_for(request.user, property_id, pk, True)
        if assignment.assignee_id != request.user.pk:
            raise PermissionDenied()
        data = SubmitInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        previous = assignment.submissions.filter(idempotency_key=values["idempotency_key"]).first()
        if previous:
            if previous.expected_version != values["version"]:
                raise Conflict("Do not reuse an idempotency key for a different request.")
            return Response(SubmissionOutput(previous).data)
        if assignment.version != values["version"] or assignment.status not in ["draft", "returned"]:
            raise Conflict("This checklist changed. Reload before submitting.")
        for item in assignment.template.items:
            key = item["key"]
            if key in assignment.waivers:
                continue
            answer = assignment.answers.get(key)
            if not answer:
                raise ValidationError(f"Complete or obtain a waiver for: {item['label_en']}")
            if item["photo_required"] and not answer["evidence_ids"]:
                raise ValidationError("Required photo evidence is missing.")
            if item["inventory_required"]:
                from .models import InventoryCount

                if not InventoryCount.objects.filter(
                    property=assignment.property, business_date=assignment.business_date
                ).exists():
                    raise ValidationError("Submit the Sunday inventory count or obtain a GM waiver.")
        from .quality import quality_score

        submission = Submission.objects.create(
            assignment=assignment,
            revision=assignment.submissions.count() + 1,
            idempotency_key=values["idempotency_key"],
            expected_version=values["version"],
            submitted_by=request.user,
            snapshot={
                "template": TemplateOutput(assignment.template).data,
                "answers": assignment.answers,
                "waivers": assignment.waivers,
                **({"quality_score": quality_score(assignment)} if assignment.template.kind == "quality_walk" else {}),
            },
        )
        if assignment.template.kind == "quality_walk":
            from .quality import record_findings

            record_findings(assignment, submission, request.user)
        for key, answer in assignment.answers.items():
            if answer["state"] == "exception":
                Handover.objects.get_or_create(assignment=assignment, item_key=key, defaults={"note": answer["reason"]})
        assignment.status = "submitted"
        assignment.version += 1
        assignment.save()
        log(request.user, assignment.property, "checklist.submitted", submission.pk)
        return Response(SubmissionOutput(submission).data)


class ReviewInput(serializers.Serializer):
    version = serializers.IntegerField(min_value=1)
    decision = serializers.ChoiceField(choices=["review", "approve", "return", "reopen"])
    reason = serializers.CharField(max_length=2000, allow_blank=True, default="")


class ReviewView(APIView):
    @extend_schema(request=ReviewInput, responses=AssignmentOutput)
    @transaction.atomic
    def post(self, request, property_id, pk):
        member, assignment = assignment_for(request.user, property_id, pk, True)
        if not can_review(member, assignment) or (member.role != "gm" and assignment.assignee_id == request.user.pk):
            raise PermissionDenied()
        data = ReviewInput(data=request.data)
        data.is_valid(raise_exception=True)
        decision, reason = data.validated_data["decision"], data.validated_data["reason"]
        if data.validated_data["version"] != assignment.version:
            raise Conflict("This checklist changed. Reload before reviewing.")
        if decision in ["approve", "reopen"] and member.role != "gm":
            raise PermissionDenied("Final approval and reopening require the GM.")
        if decision in ["return", "reopen"] and not reason.strip():
            raise ValidationError("A reason is required.")
        allowed = ["approved"] if decision == "reopen" else ["submitted", "reviewed"]
        if assignment.status not in allowed:
            raise Conflict("This checklist is not awaiting that review action.")
        submission = assignment.submissions.order_by("-revision").first()
        Review.objects.create(submission=submission, reviewer=request.user, decision=decision, reason=reason)
        assignment.status = {"review": "reviewed", "approve": "approved", "return": "returned", "reopen": "returned"}[
            decision
        ]
        assignment.version += 1
        assignment.save()
        log(request.user, assignment.property, f"checklist.{decision}", assignment.pk)
        return Response(AssignmentOutput(assignment).data)


class WaiverInput(serializers.Serializer):
    version = serializers.IntegerField(min_value=1)
    item_key = serializers.SlugField(max_length=80)
    reason = serializers.CharField(max_length=2000)


class WaiverView(APIView):
    @extend_schema(request=WaiverInput, responses=AssignmentOutput)
    @transaction.atomic
    def post(self, request, property_id, pk):
        membership_for(request.user, property_id, "manage_team")
        _, assignment = assignment_for(request.user, property_id, pk, True)
        data = WaiverInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        if assignment.version != values["version"] or assignment.status not in ["draft", "returned"]:
            raise Conflict("Waivers can only be granted to an editable checklist.")
        if values["item_key"] not in {item["key"] for item in assignment.template.items}:
            raise ValidationError("Unknown checklist item.")
        assignment.waivers[values["item_key"]] = {
            "reason": values["reason"],
            "actor": request.user.pk,
            "at": timezone.now().isoformat(),
        }
        assignment.version += 1
        assignment.save()
        log(request.user, assignment.property, "checklist.waived", assignment.pk)
        return Response(AssignmentOutput(assignment).data)


class HistoryView(ListAPIView):
    serializer_class = SubmissionOutput

    def get_queryset(self):
        _, assignment = assignment_for(self.request.user, self.kwargs["property_id"], self.kwargs["pk"])
        return assignment.submissions.order_by("-revision")


class PhotoInput(serializers.Serializer):
    file = serializers.FileField()
    item_key = serializers.SlugField(max_length=80)


class EvidenceOutput(serializers.Serializer):
    id = serializers.UUIDField()
    item_key = serializers.CharField()
    size = serializers.IntegerField()
    mime_type = serializers.CharField()
    created_at = serializers.DateTimeField()


class PhotoView(APIView):
    parser_classes = [MultiPartParser]

    @extend_schema(request=PhotoInput, responses={201: EvidenceOutput})
    @transaction.atomic
    def post(self, request, property_id, pk):
        _, assignment = assignment_for(request.user, property_id, pk)
        assignment = Assignment.objects.select_for_update().select_related("property", "template").get(pk=assignment.pk)
        if assignment.assignee_id != request.user.pk or assignment.status not in ["draft", "returned"]:
            raise PermissionDenied()
        data = PhotoInput(data=request.data)
        data.is_valid(raise_exception=True)
        key = data.validated_data["item_key"]
        if key not in {item["key"] for item in assignment.template.items}:
            raise ValidationError("Unknown checklist item.")
        if assignment.evidence.filter(item_key=key).count() >= 8:
            raise ValidationError("Maximum eight photos per checklist item.")
        evidence = save_photo(data.validated_data["file"], request.user, assignment.property, assignment, key)
        log(request.user, assignment.property, "evidence.uploaded", evidence.pk)
        return Response(EvidenceOutput(evidence).data, status=201)


class EvidenceDownloadView(APIView):
    @extend_schema(responses={(200, "image/jpeg"): bytes})
    def get(self, request, property_id, evidence_id):
        member = membership_for(request.user, property_id)
        evidence = get_object_or_404(Evidence, pk=evidence_id, property_id=property_id)
        if hasattr(evidence, "library_document"):
            from .workspace import library_rows

            get_object_or_404(library_rows(member), evidence=evidence)
        elif evidence.assignment_id:
            assignment_for(request.user, property_id, evidence.assignment_id)
        elif evidence.expense_id:
            from .finance import expense_rows

            get_object_or_404(expense_rows(member), pk=evidence.expense_id)
        elif evidence.work_id:
            from .work import work_rows

            get_object_or_404(work_rows(member), pk=evidence.work_id)
        elif evidence.chargeback_id:
            from .chargebacks import case_rows

            get_object_or_404(case_rows(member), pk=evidence.chargeback_id)
        elif evidence.uploaded_by_id != request.user.pk:
            membership_for(request.user, property_id, "manage_team")
        response = FileResponse(
            default_storage.open(evidence.storage_key, "rb"),
            as_attachment=True,
            filename=f"evidence-{evidence.pk}.{'pdf' if evidence.mime_type == 'application/pdf' else 'jpg'}",
            content_type=evidence.mime_type,
        )
        response["Cache-Control"] = "no-store"
        response["Content-Security-Policy"] = "default-src 'none'"
        return response


class HandoverOutput(serializers.Serializer):
    id = serializers.IntegerField()
    assignment_id = serializers.IntegerField()
    item_key = serializers.CharField()
    note = serializers.CharField()
    resolved_at = serializers.DateTimeField(allow_null=True)
    resolution = serializers.CharField()


class HandoverView(ListAPIView):
    serializer_class = HandoverOutput

    def get_queryset(self):
        member = membership_for(self.request.user, self.kwargs["property_id"])
        rows = Handover.objects.filter(assignment__property_id=self.kwargs["property_id"]).order_by(
            "resolved_at", "-id"
        )
        if member.role != "gm":
            rows = rows.filter(assignment__template__department=member.department)
        return rows


class ResolutionInput(serializers.Serializer):
    resolution = serializers.CharField(max_length=2000)


class ResolveHandoverView(APIView):
    @extend_schema(request=ResolutionInput, responses=HandoverOutput)
    @transaction.atomic
    def post(self, request, property_id, pk):
        member = membership_for(request.user, property_id)
        note = get_object_or_404(Handover.objects.select_for_update(), pk=pk, assignment__property_id=property_id)
        if member.role != "gm" and note.assignment.template.department != member.department:
            raise PermissionDenied()
        data = ResolutionInput(data=request.data)
        data.is_valid(raise_exception=True)
        if not note.resolved_at:
            note.resolution = data.validated_data["resolution"]
            note.resolved_at = timezone.now()
            note.resolved_by = request.user
            note.save()
            log(request.user, member.property, "handover.resolved", note.pk)
        return Response(HandoverOutput(note).data)


class ParticipantOutput(serializers.Serializer):
    user_id = serializers.IntegerField()
    username = serializers.CharField(source="user.username")
    department = serializers.CharField()


class ParticipantsView(ListAPIView):
    serializer_class = ParticipantOutput

    def get_queryset(self):
        member = membership_for(self.request.user, self.kwargs["property_id"], "review_operations")
        rows = (
            Membership.objects.filter(property_id=self.kwargs["property_id"], is_active=True, user__is_active=True)
            .select_related("user")
            .order_by("user__username")
        )
        return rows if member.role == "gm" else rows.filter(department=member.department)


class SummaryOutput(serializers.Serializer):
    counts = serializers.JSONField()
    overdue = serializers.IntegerField()


class SummaryView(APIView):
    @extend_schema(responses=SummaryOutput)
    def get(self, request, property_id):
        member = membership_for(request.user, property_id)
        rows = Assignment.objects.filter(property_id=property_id)
        if member.role == "employee":
            rows = rows.filter(assignee=request.user)
        elif member.role == "supervisor":
            rows = rows.filter(template__department=member.department)
        counts = {row["status"]: row["count"] for row in rows.values("status").annotate(count=Count("id"))}
        return Response(
            {
                "counts": counts,
                "overdue": rows.filter(due_at__lt=timezone.now(), status__in=["draft", "returned"]).count(),
            }
        )
