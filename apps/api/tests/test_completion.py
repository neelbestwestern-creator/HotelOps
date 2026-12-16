from datetime import date, timedelta
from io import BytesIO
import pytest
from django.utils import timezone
from openpyxl import load_workbook
from rest_framework.test import APIClient
from operations.models import Assignment, TemplateVersion
from test_team import team as team_fixture
from test_identity import login
from test_checklists import route, template_data

team = team_fixture
pytestmark = pytest.mark.django_db


@pytest.fixture
def completion(team):
    client, gm, one, two, worker = team
    desk = TemplateVersion.objects.create(property=one, **template_data())
    housekeeping = TemplateVersion.objects.create(
        property=one, **{**template_data(), "key": "cleaning", "department": "housekeeping"}
    )
    for user, template, status in [
        (worker.user, desk, "returned"),
        (gm, desk, "approved"),
        (gm, housekeeping, "draft"),
    ]:
        Assignment.objects.create(
            property=one,
            template=template,
            assignee=user,
            business_date=date(2026, 12, 13),
            shift="NA",
            template_key=template.key,
            due_at=timezone.now() - timedelta(days=1),
            status=status,
        )
    other = TemplateVersion.objects.create(property=two, **template_data())
    Assignment.objects.create(
        property=two,
        template=other,
        assignee=gm,
        business_date=date(2026, 12, 13),
        shift="NA",
        template_key=other.key,
        due_at=timezone.now(),
        status="approved",
    )
    return team


QUERY = "?start_date=2026-12-13&end_date=2026-12-13"


def test_completion_totals_exports_and_role_scope(completion):
    client, gm, one, two, worker = completion
    url = route(one, "checklists/completion/")
    report = client.get(url + QUERY)
    assert report.status_code == 200
    assert report.data["totals"] == {
        "assigned": 3,
        "draft": 1,
        "returned": 1,
        "submitted": 0,
        "reviewed": 0,
        "approved": 1,
        "overdue": 2,
    }
    staff = APIClient()
    login(staff, "worker")
    own = staff.get(url + QUERY)
    assert own.data["totals"]["assigned"] == 1
    assert [row["username"] for row in own.data["employees"]] == ["worker"]
    sheet = staff.get(route(one, "checklists/completion/export/xlsx/") + QUERY)
    workbook = load_workbook(BytesIO(sheet.content)).active
    assert workbook.cell(3, 1).value == "worker"
    assert workbook.cell(4, 1).value == "Total"
    assert staff.get(route(one, "checklists/completion/export/pdf/") + QUERY).content.startswith(b"%PDF")
    for suffix in ["", "export/pdf/", "export/xlsx/"]:
        assert staff.get(route(two, "checklists/completion/" + suffix) + QUERY).status_code in [403, 404]
    worker.role = "supervisor"
    worker.save()
    assert staff.get(url + QUERY).data["totals"]["assigned"] == 2
    worker.is_active = False
    worker.save()
    assert staff.get(url + QUERY).status_code in [403, 404]


def test_completion_range_validation_and_empty_result(team):
    client, _, one, _, _ = team
    url = route(one, "checklists/completion/")
    for query in [
        "",
        "?start_date=nope&end_date=2026-12-13",
        "?start_date=2026-12-14&end_date=2026-12-13",
        "?start_date=2020-01-01&end_date=2026-12-13",
        "?start_date=2099-01-01&end_date=2099-01-02",
    ]:
        assert client.get(url + query).status_code == 400
    result = client.get(url + QUERY)
    assert result.data["employees"] == [] and result.data["totals"]["assigned"] == 0
    assert client.get(route(one, "checklists/completion/export/csv/") + QUERY).status_code == 400
