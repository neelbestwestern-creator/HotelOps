from uuid import uuid4
from unittest.mock import patch
import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient
from operations.models import CalendarEntry, LibraryDocument, LibraryFolder
from operations.evidence import EvidenceUnavailable
from test_team import team as team_fixture
from test_finance import pdf

team = team_fixture
pytestmark = pytest.mark.django_db


def url(prop, suffix):
    return f"/api/v1/properties/{prop.pk}/{suffix}"


def worker(member):
    client = APIClient()
    client.force_authenticate(member.user)
    return client


def event(**values):
    return {
        "title": "Team training",
        "department": "front_desk",
        "starts_at": "2027-02-01T09:00",
        "ends_at": "2027-02-01T10:00",
        "idempotency_key": str(uuid4()),
        **values,
    }


def test_calendar_retry_scope_department_and_version(team):
    gm, _, prop, other, member = team
    staff = worker(member)
    values = event()
    assert staff.post(url(prop, "calendar/"), values).status_code == 403
    created = gm.post(url(prop, "calendar/"), values)
    assert created.status_code == 201
    row = created.data
    assert gm.post(url(prop, "calendar/"), values).data["id"] == row["id"]
    assert gm.post(url(prop, "calendar/"), {**values, "title": "Changed"}).status_code == 409
    assert CalendarEntry.objects.count() == 1
    assert CalendarEntry.objects.get().starts_at.hour == 17  # 09:00 Pacific in February is 17:00 UTC.
    assert staff.get(url(other, "calendar/")).status_code == 404
    results = staff.get(url(prop, "calendar/?start=2027-02-01T00:00&end=2027-02-02T00:00"))
    assert results.data["count"] == 1
    assert gm.get(url(other, "calendar/?start=2027-02-01T00:00&end=2027-02-02T00:00")).data["count"] == 0
    assert staff.get(url(prop, "calendar/?start=2027-02-01T10:00&end=2027-02-02T00:00")).data["count"] == 0
    updated = {**values, "version": 1, "cancelled": True}
    endpoint = url(prop, f"calendar/{row['id']}/")
    assert staff.put(endpoint, updated).status_code == 403
    member.role = "supervisor"
    member.department = "maintenance"
    member.save()
    assert staff.put(endpoint, updated).status_code == 403
    member.department = "front_desk"
    member.save()
    assert staff.put(endpoint, {**updated, "department": "maintenance"}).status_code == 403
    result = staff.put(endpoint, updated)
    assert result.status_code == 200 and result.data["cancelled"]
    assert result.data["version"] == 2
    assert gm.put(endpoint, updated).status_code == 409
    assert gm.put(url(other, f"calendar/{row['id']}/"), updated).status_code == 404
    assert staff.post(url(prop, "calendar/"), event(title="Department meeting")).status_code == 201
    assert staff.get(url(prop, "calendar/")).status_code == 200


@pytest.mark.parametrize(
    "values", [{"ends_at": "2027-02-01T08:00"}, {"ends_at": "2027-04-01T10:00"}, {"starts_at": "invalid"}]
)
def test_calendar_rejects_invalid_dates(team, values):
    gm, _, prop, _, _ = team
    assert gm.post(url(prop, "calendar/"), event(**values)).status_code == 400


@pytest.mark.parametrize(
    "query", ["start=2027-01-01&end=2028-01-01", "start=2027-02-01&end=2027-01-01", "start=invalid"]
)
def test_calendar_bounds_date_queries(team, query):
    gm, _, prop, _, _ = team
    assert gm.get(url(prop, f"calendar/?{query}")).status_code == 400


@pytest.mark.django_db(transaction=True)
def test_library_folders_upload_retry_download_and_archive(team):
    gm, _, prop, other, member = team
    staff = worker(member)
    folders = url(prop, "library/folders/")
    assert staff.post(folders, {"name": "Training", "visibility": "staff"}).status_code == 403
    public = gm.post(folders, {"name": "Training", "visibility": "staff"}).data
    private = gm.post(folders, {"name": "Management", "visibility": "management"}).data
    assert gm.post(folders, {"name": "training", "visibility": "staff"}).status_code == 409
    assert staff.get(folders).data["count"] == 1
    assert gm.get(folders).data["count"] == 2
    foreign = LibraryFolder.objects.create(property=other, name="Foreign", visibility="staff")
    docs = url(prop, "library/documents/")
    key = str(uuid4())

    def payload(folder=public["id"], title="Training guide", request_key=key):
        return {"title": title, "folder_id": folder, "idempotency_key": request_key, "file": pdf()}

    assert staff.post(docs, payload(), format="multipart").status_code == 403
    member.role = "supervisor"
    member.save()
    assert staff.post(docs, payload(private["id"]), format="multipart").status_code == 404
    assert gm.post(docs, payload(foreign.pk), format="multipart").status_code == 404
    with patch("operations.evidence.scan"):
        created = staff.post(docs, payload(), format="multipart")
        assert created.status_code == 201
        row = created.data
        assert staff.post(docs, payload(), format="multipart").data["id"] == row["id"]
        assert staff.post(docs, payload(title="Different"), format="multipart").status_code == 409
        secret = gm.post(docs, payload(private["id"], "GM notes", str(uuid4())), format="multipart").data
    assert LibraryDocument.objects.count() == 2
    member.role = "employee"
    member.save()
    assert staff.get(docs).data["count"] == 1
    assert staff.get(docs + f"?folder={private['id']}").data["count"] == 0
    assert staff.get(docs + "?search=training").data["count"] == 1
    assert staff.get(docs + "?search=missing").data["count"] == 0
    assert gm.get(url(other, "library/documents/")).data["count"] == 0
    evidence_url = url(prop, f"evidence/{row['evidence']['id']}/")
    downloaded = staff.get(evidence_url)
    assert downloaded.status_code == 200
    assert downloaded["Cache-Control"] == "no-store"
    # Exercise response cleanup outside a wrapping test transaction, as in production.
    assert b"".join(downloaded.streaming_content).startswith(b"%PDF-")
    downloaded.close()
    assert staff.get(url(prop, f"evidence/{secret['evidence']['id']}/")).status_code == 404
    assert gm.get(url(other, f"evidence/{row['evidence']['id']}/")).status_code == 404
    archive = url(prop, f"library/documents/{row['id']}/archive/")
    assert staff.post(archive, {"version": 1, "reason": "Outdated"}).status_code == 403
    assert gm.post(archive, {"version": 2, "reason": "Outdated"}).status_code == 409
    assert gm.post(archive, {"version": 1, "reason": "Outdated"}).status_code == 204
    assert LibraryDocument.objects.get(pk=row["id"]).archive_reason == "Outdated"
    assert gm.post(archive, {"version": 2, "reason": "Again"}).status_code == 409
    assert staff.get(evidence_url).status_code == 404
    assert gm.get(evidence_url).status_code == 404
    assert staff.get(docs).data["count"] == 0


def test_library_fail_closed_invalid_files_and_queries(team):
    gm, _, prop, _, member = team
    folder = LibraryFolder.objects.create(property=prop, name="Guide", visibility="staff")
    path = url(prop, "library/documents/")
    base = {"title": "Guide", "folder_id": folder.pk, "idempotency_key": str(uuid4())}
    with patch("operations.evidence.scan", side_effect=EvidenceUnavailable()):
        assert gm.post(path, {**base, "file": pdf()}, format="multipart").status_code == 503
    assert LibraryDocument.objects.count() == 0
    with patch("operations.evidence.scan"):
        assert (
            gm.post(path, {**base, "file": SimpleUploadedFile("bad.exe", b"unsafe")}, format="multipart").status_code
            == 400
        )
    assert (
        gm.post(
            path, {**base, "file": SimpleUploadedFile("large.pdf", b"x" * (10 * 1024 * 1024 + 1))}, format="multipart"
        ).status_code
        == 400
    )
    assert gm.get(path + "?folder=bad").status_code == 400
    assert gm.get(path + "?search=" + "x" * 201).status_code == 400
    assert worker(member).get(url(prop, "library/folders/")).status_code == 200
