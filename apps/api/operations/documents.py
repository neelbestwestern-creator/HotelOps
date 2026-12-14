from django.db import transaction
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView
from core.permissions import membership_for
from core.team import Conflict, log
from .checklists import EvidenceOutput
from .evidence import save_document
from .finance import expense_rows
from .models import Expense, WorkItem
from .work import work_rows


class DocumentInput(serializers.Serializer):
    file = serializers.FileField()
    version = serializers.IntegerField(min_value=1)


class DocumentView(APIView):
    parser_classes = [MultiPartParser]
    kind = "expense"

    @extend_schema(request=DocumentInput, responses={201: EvidenceOutput})
    @transaction.atomic
    def post(self, request, property_id, pk):
        member = membership_for(request.user, property_id)
        rows, model = (expense_rows(member), Expense) if self.kind == "expense" else (work_rows(member), WorkItem)
        get_object_or_404(rows, pk=pk)
        row = model.objects.select_for_update().get(pk=pk)
        data = DocumentInput(data=request.data)
        data.is_valid(raise_exception=True)
        if row.version != data.validated_data["version"]:
            raise Conflict("This record changed. Reload before uploading.")
        if self.kind == "expense":
            if row.submitted_by_id != request.user.pk or row.status not in ["draft", "rejected"]:
                raise PermissionDenied("Only the submitter can attach receipts before submission.")
        elif row.status in ["closed", "cancelled"]:
            raise Conflict("Closed work cannot be changed.")
        if row.evidence.count() >= 20:
            raise ValidationError("Maximum 20 documents per record.")
        evidence = save_document(data.validated_data["file"], request.user, member.property, **{self.kind: row})
        row.version += 1
        row.save(update_fields=["version"])
        log(request.user, member.property, "evidence.uploaded", evidence.pk)
        return Response(EvidenceOutput(evidence).data, status=201)
