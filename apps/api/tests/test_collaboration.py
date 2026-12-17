from uuid import uuid4
from datetime import date
import pytest
from rest_framework.test import APIClient
from core.models import Membership, User
from operations.models import LeaveRequest, Notification, PropertyPost, WorkItem
from test_team import team as team_fixture

team = team_fixture
pytestmark = pytest.mark.django_db


def url(prop, suffix):
    return f"/api/v1/properties/{prop.pk}/{suffix}"


def as_user(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def request_data(**kwargs):
    return {
        "start_date": "2027-02-01",
        "end_date": "2027-02-02",
        "reason": "Personal",
        "idempotency_key": str(uuid4()),
        **kwargs,
    }


def test_discussions_threads_task_permissions_and_retries(team):
    gm, _, prop, other, member = team
    worker = as_user(member.user)
    values = {"body": "Check the lobby lights", "idempotency_key": str(uuid4())}
    created = worker.post(url(prop, "discussions/"), values, format="json")
    assert created.status_code == 201
    pk = created.data["id"]
    assert worker.post(url(prop, "discussions/"), values).data["id"] == pk
    assert worker.post(url(prop, "discussions/"), {**values, "body": "Changed"}).status_code == 409
    assert worker.get(url(other, "discussions/")).status_code == 404
    reply = {"body": "On it", "parent_id": pk, "idempotency_key": str(uuid4())}
    child = worker.post(url(prop, "discussions/"), reply).data["id"]
    assert (
        worker.post(
            url(prop, "discussions/"), {**reply, "parent_id": child, "idempotency_key": str(uuid4())}
        ).status_code
        == 404
    )
    assert gm.post(url(other, "discussions/"), {**reply, "idempotency_key": str(uuid4())}).status_code == 404
    assert worker.get(url(prop, "discussions/")).data["results"][0]["reply_count"] == 1
    assert worker.get(url(prop, f"discussions/?parent={pk}")).data["count"] == 1
    assert worker.get(url(prop, "discussions/?parent=bad")).status_code == 400
    assert gm.get(url(other, f"discussions/?parent={pk}")).status_code == 404
    task = {"title": "Fix lobby lights", "department": "maintenance", "due_date": "2027-01-02"}
    assert worker.post(url(prop, f"discussions/{pk}/task/"), task).status_code == 403
    converted = gm.post(url(prop, f"discussions/{pk}/task/"), task)
    assert converted.status_code == 200
    assert converted.data["work_id"]
    assert gm.post(url(prop, f"discussions/{pk}/task/"), task).data["work_id"] == converted.data["work_id"]
    assert WorkItem.objects.count() == 1
    assert gm.post(url(other, f"discussions/{pk}/task/"), task).status_code == 404
    member.role = "supervisor"
    member.save()
    assert worker.post(url(prop, f"discussions/{child}/task/"), task).status_code == 403
    task["department"] = member.department
    assert worker.post(url(prop, f"discussions/{child}/task/"), task).status_code == 200
    PropertyPost.objects.bulk_create(
        [PropertyPost(property=prop, author=member.user, body=str(i), idempotency_key=uuid4()) for i in range(55)]
    )
    page = worker.get(url(prop, "discussions/"))
    assert len(page.data["results"]) == 50 and page.data["next"]


def test_leave_privacy_approval_chain_and_audit(team):
    gm, gm_user, prop, other, member = team
    worker = as_user(member.user)
    supervisor = User.objects.create_user("supervisor", "supervisor@example.invalid")
    Membership.objects.create(user=supervisor, property=prop, role="supervisor", department=member.department)
    reviewer = as_user(supervisor)
    outsider = User.objects.create_user("outsider", "outsider@example.invalid")
    outsider_member = Membership.objects.create(user=outsider, property=prop, role="employee", department="maintenance")
    outside = as_user(outsider)
    payload = request_data()
    created = worker.post(url(prop, "time-off/"), payload)
    assert created.status_code == 201
    pk = created.data["id"]
    route = url(prop, f"time-off/{pk}/action/")
    assert worker.post(url(prop, "time-off/"), payload).data["id"] == pk
    assert worker.post(url(prop, "time-off/"), {**payload, "reason": "Changed"}).status_code == 409
    assert worker.post(url(prop, "time-off/"), request_data()).status_code == 409
    assert worker.get(url(other, "time-off/")).status_code == 404
    assert outside.get(url(prop, "time-off/")).data["count"] == 0
    outsider_member.role = "supervisor"
    outsider_member.save()
    assert outside.get(url(prop, "time-off/")).data["count"] == 0
    decision = {"version": 1, "action": "approve", "note": "Coverage checked"}
    assert worker.post(route, decision).status_code == 403
    assert reviewer.post(route, decision).status_code == 403
    assert outside.post(route, decision).status_code == 404
    assert gm.post(url(other, f"time-off/{pk}/action/"), decision).status_code == 404
    reviewed = reviewer.post(route, {**decision, "action": "review"})
    assert reviewed.data["status"] == "reviewed"
    assert gm.post(route, decision).status_code == 409
    assert reviewer.post(route, {**decision, "version": 2, "action": "review"}).status_code == 409
    approved = gm.post(route, {**decision, "version": 2})
    assert approved.data["status"] == "approved"
    assert len(approved.data["decisions"]) == 2
    assert worker.post(route, {**decision, "version": 3, "action": "cancel"}).status_code == 403
    assert gm.post(route, {**decision, "version": 3, "action": "cancel"}).data["status"] == "cancelled"
    assert gm.post(route, {**decision, "version": 4, "action": "cancel"}).status_code == 409
    assert Notification.objects.filter(user=gm_user, kind="leave").exists()
    assert Notification.objects.filter(user=member.user, kind="leave").count() == 3
    own = gm.post(url(prop, "time-off/"), request_data()).data
    assert gm.post(url(prop, f"time-off/{own['id']}/action/"), decision).status_code == 403
    assert worker.post(url(prop, "time-off/"), request_data()).status_code == 201


@pytest.mark.parametrize(
    "changes", [{"end_date": "2027-01-01"}, {"end_date": "2029-01-01"}, {"hours": "2"}, {"hours": "25"}, {"hours": "0"}]
)
def test_leave_date_and_hour_validation(team, changes):
    _, _, prop, _, member = team
    assert as_user(member.user).post(url(prop, "time-off/"), request_data(**changes)).status_code == 400


def test_hourly_leave_cancel_decline_and_mywork_scopes(team):
    gm, gm_user, prop, other, member = team
    worker = as_user(member.user)
    created = worker.post(url(prop, "time-off/"), request_data(end_date="2027-02-01", hours="2"))
    assert created.status_code == 201 and created.data["hours"] == "2.00"
    route = url(prop, f"time-off/{created.data['id']}/action/")
    assert worker.post(route, {"version": 1, "action": "cancel", "note": "Plans changed"}).data["status"] == "cancelled"
    second = worker.post(url(prop, "time-off/"), request_data()).data
    assert (
        gm.post(
            url(prop, f"time-off/{second['id']}/action/"),
            {"version": 1, "action": "decline", "note": "Discuss alternate dates"},
        ).data["status"]
        == "declined"
    )
    LeaveRequest.objects.create(
        property=prop,
        requester=member.user,
        department=member.department,
        start_date=date(2027, 3, 1),
        end_date=date(2027, 3, 2),
        idempotency_key=uuid4(),
    )
    for owner, property_, title in [
        (member.user, prop, "My task"),
        (gm_user, prop, "Other task"),
        (member.user, other, "Other property"),
    ]:
        WorkItem.objects.create(
            property=property_,
            reported_by=gm_user,
            assignee=owner,
            kind="compliance",
            department="front_desk",
            title=title,
            due_date=date(2027, 1, 1),
        )
    groups = worker.get(url(prop, "my-work/")).data
    tasks = next(g for g in groups if g["key"] == "myTasks")
    assert tasks["count"] == 1 and tasks["items"][0]["title"] == "My task"
    assert not any(g["key"].endswith("Reviews") for g in groups)
    assert worker.get(url(other, "my-work/")).status_code == 404
    groups = gm.get(url(prop, "my-work/")).data
    assert next(g for g in groups if g["key"] == "leaveReviews")["count"] == 1
    member.role = "supervisor"
    member.save()
    groups = worker.get(url(prop, "my-work/")).data
    assert next(g for g in groups if g["key"] == "leaveReviews")["count"] == 0
    assert not any(g["key"] in ["roomReviews", "expenseReviews"] for g in groups)


def test_quality_starter_is_a_property_scoped_reviewable_draft(team):
    gm, _, prop, other, member = team
    path = url(prop, "templates/quality-starter/")
    assert as_user(member.user).post(path, {}).status_code == 403
    first = gm.post(path, {})
    assert first.status_code == 201
    assert first.data["kind"] == "quality_walk" and not first.data["published"]
    assert len(first.data["items"]) == 6
    assert all(item["section_es"] and item["label_es"] for item in first.data["items"])
    assert gm.post(path, {}).data["id"] == first.data["id"]
    assert gm.post(url(other, "templates/quality-starter/"), {}).data["id"] != first.data["id"]
