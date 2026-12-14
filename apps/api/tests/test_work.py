from uuid import uuid4
import pytest
from rest_framework.test import APIClient
from core.models import Membership, User
from operations.models import Room, RoomJob, WorkItem
from test_team import team as team_fixture
from test_identity import login
from test_checklists import route

team = team_fixture
pytestmark = pytest.mark.django_db


@pytest.fixture
def hotel(team):
    client, gm, one, two, member = team
    member.department = "housekeeping"
    member.save()
    room = client.post(route(one, "rooms/"), {"number": "101", "room_type": "King", "floor": "1"})
    worker = APIClient()
    login(worker, "worker")
    return team, worker, room.data["id"]


def job_data(room, user, kind="checkout"):
    return {
        "room_id": room,
        "assignee_id": user,
        "business_date": "2026-12-14",
        "kind": kind,
        "idempotency_key": str(uuid4()),
    }


def test_cleaning_inspection_reclean_and_readiness(hotel):
    (client, _, one, _, member), worker, room = hotel
    data = job_data(room, member.user_id)
    first = client.post(route(one, "housekeeping/"), data, format="json")
    assert first.status_code == 201
    assert first.data["planned_minutes"] == 30
    assert client.post(route(one, "housekeeping/"), data, format="json").data["id"] == first.data["id"]
    url = route(one, f"housekeeping/{first.data['id']}/action/")
    assert worker.post(url, {"version": 1, "action": "start"}).status_code == 400
    assert (
        worker.post(
            url, {"version": 1, "action": "start", "guest_absent": True, "policy_acknowledged": True}
        ).status_code
        == 200
    )
    assert worker.post(url, {"version": 2, "action": "complete"}).data["status"] == "inspection"
    assert worker.post(url, {"version": 3, "action": "pass", "note": "Done"}).status_code == 403
    assert client.post(url, {"version": 3, "action": "reclean", "note": "Recheck floor"}).status_code == 200
    assert (
        worker.post(
            url, {"version": 4, "action": "start", "guest_absent": True, "policy_acknowledged": True}
        ).status_code
        == 200
    )
    worker.post(url, {"version": 5, "action": "complete"})
    passed = client.post(url, {"version": 6, "action": "pass", "note": "Verified"})
    assert passed.data["status"] == "complete"
    assert len(passed.data["inspections"]) == 2
    assert Room.objects.get(pk=room).readiness == "ready"


def test_stayover_request_property_scope_and_duplicate_room(hotel):
    (client, _, one, two, member), worker, room = hotel
    data = job_data(room, member.user_id, "stayover")
    assert client.post(route(one, "housekeeping/"), data, format="json").status_code == 400
    data["service_requested"] = True
    assert client.post(route(two, "housekeeping/"), data, format="json").status_code == 404
    created = client.post(route(one, "housekeeping/"), data, format="json")
    assert created.status_code == 201
    assert created.data["planned_minutes"] == 15
    assert (
        client.post(route(one, "housekeeping/"), {**data, "idempotency_key": str(uuid4())}, format="json").status_code
        == 409
    )
    assert worker.post(route(one, "housekeeping/"), data, format="json").status_code == 403


def test_out_of_order_and_room_edit_lock(hotel):
    (client, _, one, two, member), _, room = hotel
    data = {"number": "101", "room_type": "King", "floor": "1", "out_of_order": True, "version": 1}
    assert client.patch(route(two, f"rooms/{room}/"), data).status_code == 404
    assert client.patch(route(one, f"rooms/{room}/"), data).status_code == 200
    assert client.patch(route(one, f"rooms/{room}/"), data).status_code == 409
    assert client.post(route(one, "housekeeping/"), job_data(room, member.user_id), format="json").status_code == 400


def test_housekeepers_only_see_own_assignments(hotel):
    (client, _, one, _, member), worker, room = hotel
    client.post(route(one, "housekeeping/"), job_data(room, member.user_id), format="json")
    other = User.objects.create_user("other", "other@example.invalid", "example-pass-123")
    Membership.objects.create(user=other, property=one, role="employee", department="housekeeping")
    outsider = APIClient()
    login(outsider, "other")
    assert outsider.get(route(one, "housekeeping/")).data["count"] == 0
    assert worker.get(route(one, "housekeeping/")).data["count"] == 1


def work_data():
    return {
        "kind": "maintenance",
        "department": "maintenance",
        "title": "Inspect pump",
        "description": "Synthetic work item",
        "due_date": "2026-12-20",
        "recurrence_days": 30,
    }


def test_work_assignment_verification_and_preventive_schedule(hotel):
    (client, gm, one, two, member), worker, room = hotel
    member.department = "maintenance"
    member.save()
    data = {**work_data(), "assignee_id": member.user_id, "room_id": room}
    result = client.post(route(one, "work/"), data)
    assert result.status_code == 201
    url = route(one, f"work/{result.data['id']}/action/")
    assert worker.post(url, {"version": 1, "action": "start", "note": "Starting"}).data["status"] == "in_progress"
    assert (
        worker.post(url, {"version": 2, "action": "complete", "note": "Repaired", "cost": "10.25"}).data["status"]
        == "verification"
    )
    assert worker.post(url, {"version": 3, "action": "verify", "note": "Checked"}).status_code == 403
    assert client.post(url, {"version": 3, "action": "verify", "note": "Verified repair"}).data["status"] == "closed"
    assert WorkItem.objects.count() == 2
    assert client.post(url, {"version": 4, "action": "verify", "note": "Retry"}).status_code == 409
    assert WorkItem.objects.count() == 2
    assert client.get(route(two, "work/")).data["count"] == 0
    assert (
        client.post(
            route(two, f"work/{result.data['id']}/action/"), {"version": 4, "action": "note", "note": "No"}
        ).status_code
        == 404
    )


def test_reporting_and_supervisor_department_boundaries(hotel):
    (client, gm, one, _, member), worker, _ = hotel
    data = {**work_data(), "recurrence_days": None}
    report = worker.post(route(one, "work/"), data, format="json")
    assert report.status_code == 201
    assert worker.post(route(one, "work/"), work_data()).status_code == 403
    member.role = "supervisor"
    member.save()
    assert (
        worker.post(
            route(one, f"work/{report.data['id']}/action/"),
            {"version": 1, "action": "assign", "assignee_id": member.user_id, "note": "Assign"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            route(one, f"work/{report.data['id']}/action/"),
            {"version": 1, "action": "assign", "assignee_id": gm.pk, "note": "GM"},
        ).status_code
        == 200
    )


def test_cart_standard(hotel):
    (client, _, one, _, member), _, _ = hotel
    result = client.post(route(one, "housekeeping/"), job_data(None, member.user_id, "cart"), format="json")
    assert result.status_code == 201
    assert RoomJob.objects.get(pk=result.data["id"]).planned_minutes == 10
