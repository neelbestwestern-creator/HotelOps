from io import BytesIO
from unittest.mock import patch
import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from pypdf import PdfReader, PdfWriter
from rest_framework.test import APIClient
from operations.models import CasePacket, ChargebackCase, Expense
from operations.evidence import EvidenceUnavailable
from test_team import team as team_fixture
from test_identity import login
from test_checklists import route

team = team_fixture
pytestmark = pytest.mark.django_db


def pdf():
    writer = PdfWriter()
    writer.add_blank_page(width=612, height=792)
    output = BytesIO()
    writer.write(output)
    return SimpleUploadedFile("receipt.pdf", output.getvalue(), content_type="application/pdf")


def expense_data():
    return {
        "business_date": "2026-12-14",
        "description": "Replacement towels",
        "category": "supplies",
        "amount": "23.45",
    }


def test_expense_receipt_approval_and_immutable_revision(team):
    gm, _, one, two, member = team
    worker = APIClient()
    login(worker, "worker")
    result = worker.post(route(one, "expenses/"), expense_data())
    assert result.status_code == 201
    pk = result.data["id"]
    base = f"expenses/{pk}/"
    assert worker.post(route(one, base + "action/"), {"action": "submit", "version": 1}).status_code == 409
    with patch("operations.evidence.scan"):
        receipt = worker.post(route(one, base + "evidence/"), {"version": 1, "file": pdf()}, format="multipart")
    assert receipt.status_code == 201
    assert gm.get(route(two, f"evidence/{receipt.data['id']}/")).status_code == 404
    assert worker.post(route(one, base + "action/"), {"action": "submit", "version": 2}).data["status"] == "submitted"
    assert worker.post(route(one, base + "action/"), {"action": "approve", "version": 3}).status_code == 403
    assert worker.patch(route(one, base), {**expense_data(), "version": 3}).status_code == 409
    assert gm.post(route(one, base + "action/"), {"action": "reject", "version": 3}).status_code == 409
    assert (
        gm.post(route(one, base + "action/"), {"action": "reject", "version": 3, "note": "Fix amount"}).status_code
        == 200
    )
    assert worker.patch(route(one, base), {**expense_data(), "amount": "24.00", "version": 4}).status_code == 200
    assert worker.post(route(one, base + "action/"), {"action": "submit", "version": 5}).status_code == 200
    approved = gm.post(route(one, base + "action/"), {"action": "approve", "version": 6})
    assert approved.data["status"] == "approved"
    assert approved.data["revisions"][0]["snapshot"]["amount"] == "23.45"
    assert gm.post(route(one, base + "action/"), {"action": "reconcile", "version": 7}).status_code == 409
    assert (
        gm.post(route(one, base + "action/"), {"action": "reconcile", "version": 7, "reference": "ledger-7"}).data[
            "status"
        ]
        == "reconciled"
    )
    with patch("operations.evidence.scan"):
        assert (
            worker.post(route(one, base + "evidence/"), {"version": 8, "file": pdf()}, format="multipart").status_code
            == 403
        )
    assert Expense.objects.get(pk=pk).approved_by_id != member.user_id


def test_documents_fail_closed_and_finance_scope(team):
    gm, _, one, _, member = team
    result = gm.post(route(one, "expenses/"), expense_data())
    base = f"expenses/{result.data['id']}/evidence/"
    with patch("operations.evidence.scan", side_effect=EvidenceUnavailable):
        assert gm.post(route(one, base), {"version": 1, "file": pdf()}, format="multipart").status_code == 503
    with patch("operations.evidence.scan"):
        bad = SimpleUploadedFile("bad.pdf", b"%PDF-invalid")
        assert gm.post(route(one, base), {"version": 1, "file": bad}, format="multipart").status_code == 400
    worker = APIClient()
    login(worker, "worker")
    assert worker.get(route(one, "expenses/")).data["count"] == 0
    assert worker.post(route(one, base), {"version": 1, "file": pdf()}, format="multipart").status_code == 404
    assert gm.post(route(one, "expenses/"), {**expense_data(), "amount": "-1"}).status_code == 400


def case_data(member):
    return {
        "case_reference": "CB-1",
        "processor": "Manual test",
        "reason_code": "owner-supplied",
        "category": "other",
        "amount": "100.00",
        "last_four": "1234",
        "reservation_reference": "REF-1",
        "deadline": "2026-12-20T12:00:00-08:00",
        "assignee_id": member.user_id,
    }


def test_case_approval_packet_freeze_submission_and_outcome(team):
    gm, _, one, two, member = team
    result = gm.post(route(one, "chargebacks/"), case_data(member))
    assert result.status_code == 201
    pk = result.data["id"]
    base = f"chargebacks/{pk}/"
    assert gm.post(route(one, "chargebacks/"), case_data(member)).status_code == 409
    assert gm.post(route(one, base + "action/"), {"action": "approve", "version": 1}).status_code == 409
    worker = APIClient()
    login(worker, "worker")
    assert (
        worker.post(
            route(one, base + "action/"),
            {"action": "save_response", "version": 1, "response": "See the attached transaction record."},
        ).status_code
        == 200
    )
    with patch("operations.evidence.scan"):
        document = worker.post(
            route(one, base + "evidence/"), {"version": 2, "category": "folio", "file": pdf()}, format="multipart"
        )
    assert document.status_code == 201
    assert (
        worker.post(
            route(one, base + "action/"),
            {"action": "waive", "version": 3, "category": "communication", "note": "Not applicable"},
        ).status_code
        == 403
    )
    assert (
        gm.post(
            route(one, base + "action/"),
            {"action": "waive", "version": 3, "category": "communication", "note": "No guest communication exists"},
        ).status_code
        == 200
    )
    assert gm.post(route(one, base + "action/"), {"action": "approve", "version": 4}).data["status"] == "approved"
    packet = CasePacket.objects.get(case_id=pk)
    assert packet.snapshot["sources"][0]["category"] == "folio"
    response = worker.get(route(one, base + "packet/"))
    assert len(PdfReader(BytesIO(b"".join(response.streaming_content))).pages) == 2
    assert gm.get(route(two, base + "packet/")).status_code == 404
    assert (
        worker.post(
            route(one, base + "action/"), {"action": "save_response", "version": 5, "response": "Changed"}
        ).status_code
        == 409
    )
    assert gm.post(route(one, base + "action/"), {"action": "approve", "version": 5}).status_code == 409
    assert gm.post(route(one, base + "action/"), {"action": "mark_submitted", "version": 5}).status_code == 409
    assert (
        gm.post(
            route(one, base + "action/"), {"action": "mark_submitted", "version": 5, "reference": "portal-confirmation"}
        ).status_code
        == 200
    )
    assert (
        gm.post(
            route(one, base + "action/"),
            {"action": "outcome", "version": 6, "outcome": "won", "recovered_amount": "30"},
        ).status_code
        == 400
    )
    assert (
        gm.post(
            route(one, base + "action/"),
            {"action": "outcome", "version": 6, "outcome": "partial", "recovered_amount": "30"},
        ).data["status"]
        == "closed"
    )
    assert ChargebackCase.objects.get(pk=pk).recovered_amount == 30


def test_case_scope_masking_and_payment_resolution(team):
    gm, _, one, two, member = team
    assert gm.post(route(two, "chargebacks/"), case_data(member)).status_code == 404
    assert (
        gm.post(route(one, "chargebacks/"), {**case_data(member), "last_four": "1234567890123456"}).status_code == 400
    )
    worker = APIClient()
    login(worker, "worker")
    assert worker.post(route(one, "chargebacks/"), case_data(member)).status_code == 403
    data = {"kind": "refund", "reference": "R-1", "amount": "15", "notes": "Needs review", "last_four": "1234"}
    result = worker.post(route(one, "payments/"), data)
    assert result.status_code == 201
    url = route(one, f"payments/{result.data['id']}/resolve/")
    assert worker.post(url, {"version": 1, "resolution": "Verified"}).status_code == 403
    assert gm.post(url, {"version": 1, "resolution": "Verified in external ledger"}).status_code == 200
    assert gm.post(url, {"version": 1, "resolution": "Again"}).status_code == 409
    member.department = "housekeeping"
    member.save()
    assert worker.get(route(one, "payments/")).status_code == 403
