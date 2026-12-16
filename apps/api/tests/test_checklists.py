from datetime import date
from io import BytesIO
from uuid import uuid4
import pytest
from PIL import Image
from django.core.exceptions import ValidationError as ModelValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient
from core.models import Membership, User
from operations.models import Assignment, Submission, TemplateVersion, Handover
from operations.evidence import EvidenceUnavailable
from test_team import team as team_fixture
from test_identity import login

pytestmark = pytest.mark.django_db
team = team_fixture


def route(prop, path):
    return f"/api/v1/properties/{prop.pk}/{path}"


def template_data(photo=False):
    return {
        "key": "daily",
        "version": 1,
        "title_en": "Daily checks",
        "title_es": "Revisión diaria",
        "department": "front_desk",
        "shift": "NA",
        "weekdays": [6],
        "items": [
            {"key": "rounds", "label_en": "Complete rounds", "label_es": "Completar rondas", "photo_required": photo}
        ],
    }


@pytest.fixture
def checklist(team, request):
    client, gm, one, two, member = team
    template = client.post(route(one, "templates/"), template_data(getattr(request, "param", False)), format="json")
    assert template.status_code == 201
    tid = template.data["id"]
    assert client.post(route(one, f"templates/{tid}/publish/")).status_code == 200
    assignment = client.post(
        route(one, "checklists/"), {"template_id": tid, "assignee_id": member.user_id, "business_date": "2026-12-13"}
    )
    assert assignment.status_code == 201
    worker = APIClient()
    login(worker, "worker")
    return team, worker, assignment.data["id"], tid


def answer(worker, prop, aid, state="done", reason="", evidence=None, version=1):
    return worker.patch(
        route(prop, f"checklists/{aid}/"),
        {"version": version, "answers": {"rounds": {"state": state, "reason": reason, "evidence_ids": evidence or []}}},
        format="json",
    )


def submit(worker, prop, aid, version=2, key=None):
    return worker.post(
        route(prop, f"checklists/{aid}/submit/"), {"version": version, "idempotency_key": str(key or uuid4())}
    )


def test_template_validation_versions_and_immutability(checklist):
    (client, _, one, _, _), _, _, tid = checklist
    existing = TemplateVersion.objects.get(pk=tid)
    existing.title_en = "Changed"
    with pytest.raises(ModelValidationError):
        existing.save()
    data = template_data()
    assert client.post(route(one, "templates/"), data, format="json").status_code == 400
    data["version"] = 2
    data["items"] *= 2
    assert client.post(route(one, "templates/"), data, format="json").status_code == 400


def test_sunday_assignment_deduplication_and_weekday(checklist):
    (client, _, one, _, member), _, aid, tid = checklist
    request = {"template_id": tid, "assignee_id": member.user_id, "business_date": "2026-12-13"}
    assert client.post(route(one, "checklists/"), request).data["id"] == aid
    request["business_date"] = "2026-12-14"
    assert client.post(route(one, "checklists/"), request).status_code == 400
    assignment = Assignment.objects.get(pk=aid)
    assert assignment.business_date == date(2026, 12, 13)
    assert assignment.due_at.astimezone(__import__("zoneinfo").ZoneInfo("America/Los_Angeles")).day == 14


def test_answer_validation_concurrency_and_submission_idempotency(checklist):
    (_, _, one, _, _), worker, aid, _ = checklist
    assert submit(worker, one, aid, 1).status_code == 400
    assert answer(worker, one, aid, "na").status_code == 400
    assert answer(worker, one, aid).status_code == 200
    assert answer(worker, one, aid).status_code == 409
    key = uuid4()
    first = submit(worker, one, aid, key=key)
    assert first.status_code == 200
    assert submit(worker, one, aid, key=key).data["id"] == first.data["id"]
    assert submit(worker, one, aid, 3, key).status_code == 409
    assert Submission.objects.count() == 1
    assert answer(worker, one, aid, version=3).status_code == 409
    assert submit(worker, one, aid, 3).status_code == 409


def test_review_return_correction_history_and_gm_approval(checklist):
    (client, _, one, _, _), worker, aid, _ = checklist
    answer(worker, one, aid)
    submit(worker, one, aid)
    review = route(one, f"checklists/{aid}/review/")
    assert client.post(review, {"version": 3, "decision": "return"}).status_code == 400
    assert client.post(review, {"version": 3, "decision": "return", "reason": "Please verify"}).status_code == 200
    assert answer(worker, one, aid, "na", "Not applicable today", version=4).status_code == 200
    assert submit(worker, one, aid, 5).status_code == 200
    assert client.post(review, {"version": 6, "decision": "approve"}).status_code == 200
    history = worker.get(route(one, f"checklists/{aid}/history/")).data["results"]
    assert len(history) == 2
    assert history[1]["snapshot"]["answers"]["rounds"]["state"] == "done"
    assert history[0]["snapshot"]["answers"]["rounds"]["state"] == "na"
    assert client.post(review, {"version": 7, "decision": "reopen", "reason": "New finding"}).status_code == 200
    assert client.post(review, {"version": 8, "decision": "approve"}).status_code == 409
    submission = Submission.objects.first()
    with pytest.raises(ModelValidationError):
        submission.save()


def test_gm_waiver_only_and_reason(checklist):
    (client, _, one, _, _), worker, aid, _ = checklist
    url = route(one, f"checklists/{aid}/waive/")
    assert worker.post(url, {"version": 1, "item_key": "rounds", "reason": "No"}).status_code == 403
    assert client.post(url, {"version": 1, "item_key": "rounds", "reason": ""}).status_code == 400
    assert client.post(url, {"version": 1, "item_key": "rounds", "reason": "Approved exception"}).status_code == 200
    assert submit(worker, one, aid).status_code == 200


def test_cross_property_and_other_employee_denial(checklist):
    (client, _, one, two, _), worker, aid, tid = checklist
    assert client.get(route(two, f"checklists/{aid}/")).status_code == 404
    assert worker.get(route(two, "checklists/")).status_code == 404
    other = User.objects.create_user("other", "other@example.invalid", "example-pass-123")
    Membership.objects.create(user=other, property=one, role="employee")
    other_client = APIClient()
    login(other_client, "other")
    assert other_client.get(route(one, f"checklists/{aid}/")).status_code == 403
    assert other_client.get(route(one, "checklists/")).data["count"] == 0
    assert worker.post(route(one, f"templates/{tid}/publish/")).status_code == 403


def test_supervisor_department_scope_and_final_approval(checklist):
    (client, _, one, _, member), worker, aid, _ = checklist
    supervisor = User.objects.create_user("super", "super@example.invalid", "example-pass-123")
    membership = Membership.objects.create(user=supervisor, property=one, role="supervisor", department="housekeeping")
    reviewer = APIClient()
    login(reviewer, "super")
    assert reviewer.get(route(one, f"checklists/{aid}/")).status_code == 403
    membership.department = "front_desk"
    membership.save()
    assert reviewer.get(route(one, f"checklists/{aid}/")).status_code == 200
    answer(worker, one, aid)
    submit(worker, one, aid)
    url = route(one, f"checklists/{aid}/review/")
    assert reviewer.post(url, {"version": 3, "decision": "approve"}).status_code == 403
    assert reviewer.post(url, {"version": 3, "decision": "review"}).status_code == 200
    assert client.post(url, {"version": 3, "decision": "approve"}).status_code == 409
    assert client.post(url, {"version": 4, "decision": "approve"}).status_code == 200


def test_exception_handover_and_summary(checklist):
    (client, _, one, two, _), worker, aid, _ = checklist
    answer(worker, one, aid, "exception", "Door needs maintenance")
    submit(worker, one, aid)
    notes = worker.get(route(one, "handover/")).data["results"]
    assert notes[0]["note"] == "Door needs maintenance"
    assert client.get(route(two, "handover/")).data["count"] == 0
    assert (
        worker.post(route(one, f"handover/{notes[0]['id']}/resolve/"), {"resolution": "Verified repaired"}).status_code
        == 200
    )
    assert Handover.objects.get().resolved_by_id == worker.get("/api/v1/me/").wsgi_request.user.pk
    assert worker.get(route(one, "summary/")).data["counts"]["submitted"] == 1


def jpeg():
    output = BytesIO()
    Image.new("RGB", (10, 10), "blue").save(output, format="JPEG")
    return SimpleUploadedFile("sample.jpg", output.getvalue(), content_type="image/jpeg")


@pytest.mark.parametrize("checklist", [True], indirect=True)
def test_evidence_scanning_requirement_and_access(checklist, monkeypatch):
    (client, _, one, two, _), worker, aid, tid = checklist
    answer(worker, one, aid)
    assert submit(worker, one, aid).status_code == 400
    monkeypatch.setattr("operations.evidence.scan", lambda raw: None)
    url = route(one, f"checklists/{aid}/photos/")
    assert (
        worker.post(
            url, {"item_key": "rounds", "file": SimpleUploadedFile("fake.jpg", b"bad")}, format="multipart"
        ).status_code
        == 400
    )
    result = worker.post(url, {"item_key": "rounds", "file": jpeg()}, format="multipart")
    assert result.status_code == 201
    eid = result.data["id"]
    assert answer(worker, one, aid, evidence=[eid], version=2).status_code == 200
    assert submit(worker, one, aid, 3).status_code == 200
    assert worker.get(route(one, f"evidence/{eid}/")).status_code == 200
    assert client.get(route(two, f"evidence/{eid}/")).status_code == 404


def test_scanner_outage_rejects_upload(checklist, monkeypatch):
    (_, _, one, _, _), worker, aid, _ = checklist

    def unavailable(raw):
        raise EvidenceUnavailable()

    monkeypatch.setattr("operations.evidence.scan", unavailable)
    assert (
        worker.post(
            route(one, f"checklists/{aid}/photos/"), {"item_key": "rounds", "file": jpeg()}, format="multipart"
        ).status_code
        == 503
    )


def test_template_effective_date_preserves_earlier_assignments(team):
    client, _, prop, _, member = team
    original = template_data()
    original["weekdays"] = list(range(7))
    old = client.post(route(prop, "templates/"), original, format="json").data
    assert client.post(route(prop, f"templates/{old['id']}/publish/")).status_code == 200
    payload = {"template_id": old["id"], "assignee_id": member.user_id, "business_date": "2026-12-12"}
    earlier = client.post(route(prop, "checklists/"), payload)
    assert earlier.status_code == 201
    new = client.post(
        route(prop, "templates/"), {**original, "version": 2, "effective_from": "2026-12-13"}, format="json"
    )
    assert new.status_code == 201
    assert new.data["effective_from"] == "2026-12-13"
    tid = new.data["id"]
    assert client.post(route(prop, f"templates/{tid}/publish/")).status_code == 200
    payload["template_id"] = tid
    assert client.post(route(prop, "checklists/"), payload).status_code == 400
    payload["business_date"] = "2026-12-13"
    assert client.post(route(prop, "checklists/"), payload).status_code == 201
    preserved = Assignment.objects.get(pk=earlier.data["id"])
    assert preserved.template_id == old["id"]
    assert preserved.template.items == old["items"]
    assert client.get(route(prop, "templates/")).status_code == 200
