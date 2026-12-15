from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from threading import Barrier
from unittest.mock import patch
import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection, close_old_connections
from pypdf import PdfWriter
from rest_framework.test import APIClient
from core.models import Membership, User
from operations.models import Evidence
from test_team import team as team_fixture, path
from test_identity import login
from test_checklists import route
from test_finance import expense_data

team = team_fixture


@pytest.mark.django_db
@pytest.mark.parametrize(
    "suffix",
    [
        "rooms/",
        "housekeeping/",
        "work/",
        "inventory/skus/",
        "inventory/counts/",
        "inventory/purchases/",
        "templates/",
        "checklists/",
        "handover/",
        "participants/",
        "summary/",
        "expenses/",
        "payments/",
        "chargebacks/",
        "integrations/",
        "integrations/datasets/",
        "events/",
        "policies/",
        "metrics/",
        "reports/",
        "dashboard/",
        "notifications/",
        "jobs/",
        "linen/",
        "revenue/policy/",
        "revenue/recommendations/",
        "evidence/00000000-0000-0000-0000-000000000000/",
        "reports/1/export/pdf/",
        "chargebacks/1/packet/",
    ],
)
def test_all_resource_families_deny_unassigned_property(team, suffix):
    _, _, _, two, _ = team
    worker = APIClient()
    login(worker, "worker")
    assert worker.get(route(two, suffix)).status_code in [403, 404]


@pytest.mark.django_db
def test_pdf_active_content_is_rejected_before_storage(team):
    client, _, one, _, _ = team
    expense = client.post(route(one, "expenses/"), expense_data())
    writer = PdfWriter()
    writer.add_blank_page(width=100, height=100)
    writer.add_js("app.alert('not allowed')")
    data = BytesIO()
    writer.write(data)
    file = SimpleUploadedFile("active.pdf", data.getvalue(), "application/pdf")
    with patch("operations.evidence.scan"):
        response = client.post(
            route(one, f"expenses/{expense.data['id']}/evidence/"), {"version": 1, "file": file}, format="multipart"
        )
    assert response.status_code == 400
    assert not Evidence.objects.exists()


@pytest.mark.django_db(transaction=True)
def test_postgres_concurrent_demotions_keep_one_gm(team):
    if connection.vendor != "postgresql":
        pytest.skip("Row-lock concurrency is exercised by PostgreSQL CI, not SQLite.")
    _, gm, one, _, member = team
    member.role = "gm"
    member.save()
    first = Membership.objects.get(user=gm, property=one)
    barrier = Barrier(2)

    def demote(user_id, member_id):
        close_old_connections()
        try:
            client = APIClient()
            client.force_authenticate(User.objects.get(pk=user_id))
            barrier.wait(timeout=10)
            return client.patch(
                path(one, f"{member_id}/"),
                {"version": 1, "role": "employee", "department": "front_desk", "is_active": True},
                format="json",
            ).status_code
        finally:
            close_old_connections()

    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(demote, gm.pk, first.pk), pool.submit(demote, member.user_id, member.pk)]
        statuses = [future.result(timeout=20) for future in futures]
    assert sorted(statuses) == [200, 400]
    assert Membership.objects.filter(property=one, is_active=True, role="gm").count() == 1
