from uuid import uuid4
import pytest
from core.models import AuditEvent, Membership, User
from operations.models import TrainingCourse, TrainingAssignment
from test_team import team as team_fixture
from test_workspace_tools import url, worker

team = team_fixture
pytestmark = pytest.mark.django_db


def course_data():
    return {
        "title_en": "Safety induction",
        "title_es": "Induccion",
        "idempotency_key": str(uuid4()),
        "lessons": [
            {
                "title_en": "Escalation",
                "title_es": "Escalamiento",
                "body_en": "Contact the supervisor.",
                "body_es": "Contacte al supervisor.",
                "minutes": 5,
            },
            {
                "title_en": "Handover",
                "title_es": "Entrega",
                "body_en": "Record open work.",
                "body_es": "Registre el trabajo pendiente.",
                "minutes": 3,
            },
        ],
    }


def test_training_scope_retry_completion_and_archive(team):
    gm, _, prop, other, person = team
    staff = worker(person)
    endpoint = url(prop, "playbook/courses/")
    values = course_data()
    assert staff.post(endpoint, values, format="json").status_code == 403
    created = gm.post(endpoint, values, format="json")
    assert created.status_code == 201
    course = created.data
    assert gm.post(endpoint, values, format="json").data["id"] == course["id"]
    assert gm.post(endpoint, {**values, "title_en": "Changed"}, format="json").status_code == 409
    assert gm.get(url(other, "playbook/courses/")).data["count"] == 0
    assert staff.get(url(other, "playbook/courses/")).status_code == 404
    assert staff.get(endpoint).data["count"] == 1
    assignments = url(prop, "playbook/assignments/")
    assign = {"course_id": course["id"], "assignee_id": person.user_id, "due_date": "2020-01-01"}
    assert staff.post(assignments, assign).status_code == 403
    response = gm.post(assignments, assign)
    assert response.status_code == 201 and response.data["status"] == "overdue"
    row = response.data
    assert gm.post(assignments, assign).data["id"] == row["id"]
    assert gm.post(assignments, {**assign, "due_date": "2021-01-01"}).status_code == 409
    assert gm.post(url(other, "playbook/assignments/"), assign).status_code == 404
    acknowledge = url(prop, f"playbook/assignments/{row['id']}/acknowledge/")
    assert gm.post(acknowledge, {"lesson": 0, "acknowledge": True}).status_code == 404
    assert staff.post(acknowledge, {"lesson": 0, "acknowledge": False}).status_code == 400
    assert staff.post(acknowledge, {"lesson": 29, "acknowledge": True}).status_code == 400
    first = staff.post(acknowledge, {"lesson": 0, "acknowledge": True})
    assert first.data["progress"] == 50 and first.data["completed_at"] is None
    assert staff.post(acknowledge, {"lesson": 0, "acknowledge": True}).data == first.data
    archive = url(prop, f"playbook/courses/{course['id']}/archive/")
    assert staff.post(archive).status_code == 403
    assert gm.post(url(other, f"playbook/courses/{course['id']}/archive/")).status_code == 404
    assert gm.post(archive).data["archived"]
    assert gm.post(archive).status_code == 200
    assert staff.get(endpoint).data["count"] == 0
    assert gm.post(assignments, {**assign, "assignee_id": gm.get("/api/v1/me/").data["id"]}).status_code == 409
    complete = staff.post(acknowledge, {"lesson": 1, "acknowledge": True})
    assert complete.data["progress"] == 100 and complete.data["status"] == "complete"
    assert complete.data["completed_at"]
    assert staff.get(assignments).data["count"] == 1
    assert TrainingCourse.objects.count() == TrainingAssignment.objects.count() == 1
    assert AuditEvent.objects.filter(action="training.lesson_acknowledged").count() == 2
    assert AuditEvent.objects.filter(action="training.archived").count() == 1


def test_training_supervisor_current_department_scope_and_inactive_staff(team):
    gm, gm_user, prop, other, supervisor = team
    supervisor.role = "supervisor"
    supervisor.department = "housekeeping"
    supervisor.save()
    client = worker(supervisor)
    learner = User.objects.create_user("learner")
    person = Membership.objects.create(property=prop, user=learner, role="employee", department="housekeeping")
    foreign = Membership.objects.create(property=other, user=learner, role="employee")
    course = gm.post(url(prop, "playbook/courses/"), course_data(), format="json").data
    endpoint = url(prop, "playbook/assignments/")
    values = {"course_id": course["id"], "assignee_id": learner.pk, "due_date": "2099-01-01"}
    assert client.post(endpoint, values).status_code == 201
    assert client.get(endpoint).data["results"][0]["status"] == "assigned"
    gm_assignment = {**values, "assignee_id": gm_user.pk}
    assert client.post(endpoint, gm_assignment).status_code == 403
    assert gm.post(endpoint, gm_assignment).status_code == 201
    assert client.get(endpoint).data["count"] == 1
    assert worker(person).get(endpoint).data["count"] == 1
    person.department = "maintenance"
    person.save()
    assert client.get(endpoint).data["count"] == 0
    assert client.post(endpoint, values).status_code == 403
    person.is_active = False
    person.save()
    assert gm.post(endpoint, values).status_code == 404
    assert worker(person).get(endpoint).status_code == 404
    assert worker(foreign).get(url(other, "playbook/assignments/")).data["count"] == 0


@pytest.mark.parametrize("change", [{"lessons": []}, {"title_en": ""}, {"lessons": [{}]}])
def test_training_rejects_incomplete_courses(team, change):
    gm, _, prop, _, _ = team
    assert gm.post(url(prop, "playbook/courses/"), {**course_data(), **change}, format="json").status_code == 400


def test_training_summaries_filters_course_access_and_my_work(team):
    gm, gm_user, prop, other, person = team
    staff = worker(person)
    course = gm.post(url(prop, "playbook/courses/"), course_data(), format="json").data
    summary = staff.get(url(prop, "playbook/courses/")).data["results"][0]
    assert "lessons" not in summary and summary["lesson_count"] == 2 and summary["minutes"] == 8
    detail = url(prop, f"playbook/courses/{course['id']}/")
    assert staff.get(detail).data["lessons"] == course["lessons"]
    assert gm.get(url(other, f"playbook/courses/{course['id']}/")).status_code == 404
    endpoint = url(prop, "playbook/assignments/")
    values = {"course_id": course["id"], "assignee_id": person.user_id, "due_date": "2020-01-01"}
    row = gm.post(endpoint, values).data
    gm.post(endpoint, {**values, "assignee_id": gm_user.pk, "due_date": "2099-01-01"})
    assert gm.get(endpoint + "?mine=true").data["count"] == 1
    assert gm.get(endpoint + "?status=overdue").data["count"] == 1
    assert gm.get(endpoint + "?status=assigned").data["count"] == 1
    assert staff.get(endpoint + "?mine=false").data["count"] == 1
    assert staff.get(endpoint + "?status=invalid").status_code == 400
    group = next(r for r in staff.get(url(prop, "my-work/")).data if r["key"] == "myTraining")
    assert group["count"] == 1 and group["section"] == "playbook"
    assert group["items"][0]["title"] == course["title_en"]
    for index in range(2):
        staff.post(url(prop, f"playbook/assignments/{row['id']}/acknowledge/"), {"lesson": index, "acknowledge": True})
    assert staff.get(endpoint + "?status=complete").data["count"] == 1
    assert staff.get(endpoint + "?status=overdue").data["count"] == 0
    group = next(r for r in staff.get(url(prop, "my-work/")).data if r["key"] == "myTraining")
    assert group["count"] == 0
