import hashlib
import uuid
from decimal import Decimal
from io import BytesIO
from xml.sax.saxutils import escape
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.db import transaction
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from pypdf import PdfReader, PdfWriter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.generics import ListAPIView
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView
from core.models import Membership
from core.permissions import membership_for
from core.team import Conflict, log
from .checklists import EvidenceOutput
from .documents import DocumentInput
from .evidence import EvidenceUnavailable, save_document
from .models import ChargebackCase, CaseEvidence, CasePacket

# Internal preparation checklist; the processor's actual requirements remain authoritative.
REQUIRED = {
    "fraud": ["folio", "authorization", "registration"],
    "services_not_provided": ["folio", "service_record"],
    "duplicate": ["folio", "transaction_record"],
    "cancelled": ["folio", "cancellation_policy", "communication"],
    "other": ["folio", "communication"],
}
SLOTS = sorted({slot for slots in REQUIRED.values() for slot in slots} | {"other"})


def case_rows(member):
    rows = (
        ChargebackCase.objects.filter(property=member.property)
        .prefetch_related("documents__evidence")
        .order_by("deadline", "id")
    )
    return rows if member.role == "gm" else rows.filter(assignee=member.user)


class CaseInput(serializers.Serializer):
    case_reference = serializers.CharField(max_length=100)
    processor = serializers.CharField(max_length=100)
    reason_code = serializers.CharField(max_length=50)
    category = serializers.ChoiceField(choices=list(REQUIRED))
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))
    currency = serializers.RegexField(r"^[A-Z]{3}$", default="USD")
    last_four = serializers.RegexField(r"^\d{4}$", allow_blank=True, default="")
    reservation_reference = serializers.CharField(max_length=100)
    deadline = serializers.DateTimeField()
    assignee_id = serializers.IntegerField()


class CaseDocumentOutput(serializers.Serializer):
    evidence = EvidenceOutput()
    category = serializers.CharField()
    sequence = serializers.IntegerField()


class CaseOutput(CaseInput):
    id = serializers.IntegerField()
    status = serializers.CharField()
    response = serializers.CharField()
    waivers = serializers.JSONField()
    version = serializers.IntegerField()
    documents = CaseDocumentOutput(many=True)
    submission_reference = serializers.CharField()
    outcome = serializers.CharField()
    recovered_amount = serializers.DecimalField(max_digits=12, decimal_places=2)
    required_evidence = serializers.SerializerMethodField()

    def get_required_evidence(self, obj) -> list[str]:
        return REQUIRED[obj.category]


class CaseListView(ListAPIView):
    serializer_class = CaseOutput

    def get_queryset(self):
        return case_rows(membership_for(self.request.user, self.kwargs["property_id"]))

    @extend_schema(request=CaseInput, responses={201: CaseOutput})
    @transaction.atomic
    def post(self, request, property_id):
        member = membership_for(request.user, property_id, "manage_team")
        # Lock property to serialize duplicate references without exposing database errors.
        type(member.property).objects.select_for_update().get(pk=property_id)
        data = CaseInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        get_object_or_404(
            Membership, property_id=property_id, user_id=values["assignee_id"], is_active=True, user__is_active=True
        )
        if ChargebackCase.objects.filter(
            property_id=property_id, processor=values["processor"], case_reference=values["case_reference"]
        ).exists():
            raise Conflict("That processor case already exists.")
        row = ChargebackCase.objects.create(property=member.property, **values)
        log(request.user, member.property, "chargeback.created", row.pk)
        return Response(CaseOutput(row).data, status=201)


class CaseDocumentInput(DocumentInput):
    category = serializers.ChoiceField(choices=SLOTS)


class CaseDocumentView(APIView):
    parser_classes = [MultiPartParser]

    @extend_schema(request=CaseDocumentInput, responses={201: CaseDocumentOutput})
    @transaction.atomic
    def post(self, request, property_id, pk):
        member = membership_for(request.user, property_id)
        get_object_or_404(case_rows(member), pk=pk)
        case = ChargebackCase.objects.select_for_update().get(pk=pk)
        data = CaseDocumentInput(data=request.data)
        data.is_valid(raise_exception=True)
        if case.status != "open" or case.version != data.validated_data["version"]:
            raise Conflict("Only the current open case accepts evidence.")
        count = case.documents.count()
        if count >= 20:
            raise ValidationError("Maximum 20 documents per case.")
        evidence = save_document(data.validated_data["file"], request.user, member.property, chargeback=case)
        document = CaseEvidence.objects.create(
            case=case, evidence=evidence, category=data.validated_data["category"], sequence=count + 1
        )
        case.version += 1
        case.save(update_fields=["version"])
        log(request.user, member.property, "chargeback.evidence", case.pk)
        return Response(CaseDocumentOutput(document).data, status=201)


def make_packet(case, actor):
    snapshot = dict(CaseOutput(case).data)
    styles = getSampleStyleSheet()
    cover = BytesIO()
    parts = [Paragraph("Chargeback response", styles["Title"])]
    for label, value in [
        ("Property", case.property.name),
        ("Case", case.case_reference),
        ("Processor", case.processor),
        ("Reason code", case.reason_code),
        ("Amount", f"{case.currency} {case.amount}"),
        ("Card ending", case.last_four),
        ("Reservation", case.reservation_reference),
        ("Response", case.response),
    ]:
        parts.extend([Spacer(1, 10), Paragraph(escape(f"{label}: {value}").replace("\n", "<br/>"), styles["BodyText"])])
    parts.append(
        Paragraph(
            "Evidence follows in the recorded upload order. Internal preparation waivers are recorded in the audit snapshot.",
            styles["BodyText"],
        )
    )
    SimpleDocTemplate(cover).build(parts)
    writer = PdfWriter()
    writer.append(PdfReader(BytesIO(cover.getvalue())))
    sources = []
    for document in case.documents.select_related("evidence").order_by("sequence"):
        evidence = document.evidence
        try:
            with default_storage.open(evidence.storage_key, "rb") as file:
                content = file.read()
        except Exception as exc:
            raise EvidenceUnavailable() from exc
        if hashlib.sha256(content).hexdigest() != evidence.sha256:
            raise Conflict("Source evidence integrity check failed.")
        sources.append(
            {
                "id": str(evidence.pk),
                "sha256": evidence.sha256,
                "category": document.category,
                "sequence": document.sequence,
            }
        )
        if evidence.mime_type == "image/jpeg":
            page = BytesIO()
            canvas = Canvas(page, pagesize=(612, 792), invariant=1)
            canvas.drawImage(
                ImageReader(BytesIO(content)), 36, 36, width=540, height=720, preserveAspectRatio=True, anchor="c"
            )
            canvas.save()
            content = page.getvalue()
        reader = PdfReader(BytesIO(content))
        if len(writer.pages) + len(reader.pages) > 200:
            raise ValidationError("The combined packet exceeds 200 pages.")
        writer.append(reader)
    output = BytesIO()
    writer.write(output)
    content = output.getvalue()
    snapshot["sources"] = sources
    key = f"packets/{case.property_id}/{uuid.uuid4()}.pdf"
    try:
        key = default_storage.save(key, ContentFile(content))
    except Exception as exc:
        raise EvidenceUnavailable() from exc
    return CasePacket.objects.create(
        case=case, approved_by=actor, snapshot=snapshot, storage_key=key, sha256=hashlib.sha256(content).hexdigest()
    )


class CaseActionInput(serializers.Serializer):
    version = serializers.IntegerField(min_value=1)
    action = serializers.ChoiceField(choices=["save_response", "waive", "approve", "mark_submitted", "outcome"])
    response = serializers.CharField(max_length=10000, default="", allow_blank=True)
    category = serializers.ChoiceField(choices=SLOTS, required=False)
    note = serializers.CharField(max_length=2000, default="", allow_blank=True)
    reference = serializers.CharField(max_length=200, default="", allow_blank=True)
    outcome = serializers.ChoiceField(choices=["won", "lost", "partial"], required=False)
    recovered_amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=0, required=False)


class CaseActionView(APIView):
    @extend_schema(request=CaseActionInput, responses=CaseOutput)
    @transaction.atomic
    def post(self, request, property_id, pk):
        member = membership_for(request.user, property_id)
        get_object_or_404(case_rows(member), pk=pk)
        case = ChargebackCase.objects.select_for_update().get(pk=pk)
        data = CaseActionInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        if case.version != values["version"]:
            raise Conflict("This case changed. Reload first.")
        action = values["action"]
        if action != "save_response" and member.role != "gm":
            raise PermissionDenied("GM approval is required.")
        if action == "save_response" and case.status == "open":
            case.response = values["response"]
        elif (
            action == "waive"
            and case.status == "open"
            and values.get("category") in REQUIRED[case.category]
            and values["note"].strip()
        ):
            case.waivers[values["category"]] = {"reason": values["note"], "actor": request.user.pk}
        elif action == "approve" and case.status == "open":
            present = set(case.documents.values_list("category", flat=True)) | set(case.waivers)
            missing = set(REQUIRED[case.category]) - present
            if missing or not case.response.strip() or not case.documents.exists():
                raise Conflict(
                    "Add factual response and supporting evidence; satisfy or explicitly waive every required slot."
                )
            make_packet(case, request.user)
            case.status = "approved"
        elif action == "mark_submitted" and case.status == "approved" and values["reference"].strip():
            case.submission_reference = values["reference"]
            case.status = "submitted"
        elif (
            action == "outcome"
            and case.status == "submitted"
            and values.get("outcome")
            and "recovered_amount" in values
        ):
            amount, outcome = values["recovered_amount"], values["outcome"]
            if (
                amount > case.amount
                or (outcome == "won" and amount != case.amount)
                or (outcome == "lost" and amount != 0)
                or (outcome == "partial" and not 0 < amount < case.amount)
            ):
                raise ValidationError("Recovered amount must match the recorded outcome.")
            case.outcome, case.recovered_amount, case.status = outcome, amount, "closed"
        else:
            raise Conflict("The case is not awaiting this action, or required details are missing.")
        case.version += 1
        case.save()
        log(request.user, member.property, f"chargeback.{action}", case.pk)
        return Response(CaseOutput(case).data)


class CasePacketView(APIView):
    @extend_schema(responses={(200, "application/pdf"): bytes})
    def get(self, request, property_id, pk):
        member = membership_for(request.user, property_id)
        case = get_object_or_404(case_rows(member), pk=pk)
        packet = get_object_or_404(CasePacket, case=case)
        response = FileResponse(
            default_storage.open(packet.storage_key, "rb"),
            as_attachment=True,
            filename=f"chargeback-{case.pk}.pdf",
            content_type="application/pdf",
        )
        response["Cache-Control"] = "no-store"
        response["Content-Security-Policy"] = "default-src 'none'"
        return response
