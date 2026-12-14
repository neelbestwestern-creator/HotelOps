from datetime import date
from unittest.mock import patch
import pytest
from rest_framework.test import APIClient
from operations.models import JobRun, Notification, LinenCount
from operations.tasks import hourly_reminders, monday_purchase_drafts, run_job
from test_team import team as team_fixture
from test_checklists import route
from test_identity import login

team = team_fixture
pytestmark = pytest.mark.django_db


def test_missing_work_reminders_are_deduplicated_and_private(team):
    client, gm, one, two, member = team
    hourly_reminders()
    count = Notification.objects.count()
    hourly_reminders()
    assert Notification.objects.count() == count
    result = client.get(route(one, "notifications/"))
    assert result.data["count"] == 1
    pk = result.data["results"][0]["id"]
    assert client.post(route(one, f"notifications/{pk}/read/")).data["read_at"]
    assert client.post(route(two, f"notifications/{pk}/read/")).status_code == 404
    worker = APIClient()
    login(worker, "worker")
    assert worker.get(route(one, "notifications/")).data["count"] == 0
    assert worker.post(route(one, f"notifications/{pk}/read/")).status_code == 404
    dashboard = client.get(route(one, "dashboard/"))
    assert len(dashboard.data["properties"]) == 2
    assert all(row["latest_metrics"] is None and row["inventory_missing"] for row in dashboard.data["properties"])
    assert worker.get(route(one, "dashboard/")).status_code == 403


def test_blocked_jobs_retry_failures_and_dead_letter(team, monkeypatch):
    client, _, one, two, _ = team
    monkeypatch.setattr("operations.tasks.timezone.localdate", lambda: date(2026, 12, 14))
    assert monday_purchase_drafts() == 0
    job = JobRun.objects.get(property=one)
    assert job.status == "blocked"
    url = route(one, f"jobs/{job.pk}/retry/")
    with patch("operations.tasks.run_job.delay", side_effect=OSError("broker unavailable")):
        assert client.post(url).status_code == 503
    with patch("operations.tasks.run_job.delay") as enqueue:
        assert client.post(url).status_code == 202
        enqueue.assert_called_once_with(job.pk)
    assert client.post(route(two, f"jobs/{job.pk}/retry/")).status_code == 404
    job.refresh_from_db()
    job.kind = "invalid"
    job.save()
    for _ in range(4):
        run_job(job.pk)
    job.refresh_from_db()
    assert job.status == "dead_letter" and job.attempts == 4
    assert run_job(job.pk) == "dead_letter"
    assert client.get(route(one, "jobs/")).status_code == 200


def test_linen_counts_require_all_quantities_and_keep_history(team):
    client, _, one, two, member = team
    member.department = "laundry"
    member.save()
    result = client.post(route(one, "linen/"), {"name": "Bath towel", "location": "Cart 1", "par": 30})
    assert result.status_code == 201 and result.data["counts"] == []
    pk = result.data["id"]
    worker = APIClient()
    login(worker, "worker")
    assert worker.post(route(one, "linen/"), {"name": "Sheet", "location": "Shelf", "par": 10}).status_code == 403
    url = route(one, f"linen/{pk}/count/")
    assert worker.post(url, {"version": 1, "clean": 20, "note": "Checked"}).status_code == 400
    data = {"version": 1, "clean": 20, "soiled": 4, "damaged": 1, "note": "Physical count"}
    assert worker.post(url, data).status_code == 200
    assert worker.post(url, data).status_code == 409
    assert client.post(route(two, f"linen/{pk}/count/"), data).status_code == 404
    assert LinenCount.objects.count() == 1
    assert worker.get(route(one, "linen/")).data["results"][0]["clean"] == 20
