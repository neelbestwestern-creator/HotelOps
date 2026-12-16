from io import BytesIO
from uuid import uuid4
import pytest
from openpyxl import load_workbook
from rest_framework.test import APIClient
from operations.inventory import suggested_units, create_purchase
from operations.models import InventorySKU, InventoryCount, PurchaseDraft
from test_team import team as team_fixture
from test_identity import login
from test_checklists import route

team = team_fixture
pytestmark = pytest.mark.django_db


@pytest.fixture
def stock(team):
    client, _, one, _, _ = team
    data = {
        "code": "WATER",
        "name": "Water",
        "vendor": "Sample",
        "target": 20,
        "pack_size": 6,
        "round_to_pack": True,
        "unit_cost": "1.25",
    }
    result = client.post(route(one, "inventory/skus/"), data)
    assert result.status_code == 201
    return team, result.data["id"], data


def count_request(sku_id, date="2026-12-13", sellable=7):
    return {"business_date": date, "idempotency_key": str(uuid4()), "lines": [{"sku_id": sku_id, "sellable": sellable}]}


def test_pack_rounding():
    assert suggested_units(20, 7, 0, 6, True) == 18
    assert suggested_units(20, 7, 4, 6, True) == 12
    assert suggested_units(20, 30, 0, 6, True) == 0
    assert suggested_units(20, 7, 4, 6, False) == 9


def test_catalog_concurrency_and_property_isolation(stock):
    (client, _, one, two, _), sku, data = stock
    assert client.get(route(two, "inventory/skus/")).data["count"] == 0
    assert client.patch(route(two, f"inventory/skus/{sku}/"), {**data, "version": 1}).status_code == 404
    assert client.patch(route(one, f"inventory/skus/{sku}/"), {**data, "version": 1}).status_code == 200
    assert client.patch(route(one, f"inventory/skus/{sku}/"), {**data, "version": 1}).status_code == 409
    assert client.post(route(one, "inventory/skus/"), data).status_code == 400


def test_missing_counts_and_sunday_validation(stock):
    (client, _, one, _, _), sku, _ = stock
    url = route(one, "inventory/counts/")
    assert client.post(url, count_request(sku, "2026-12-14"), format="json").status_code == 400
    assert client.post(url, count_request(999), format="json").status_code == 400
    InventorySKU.objects.create(property=one, code="OTHER", name="Other")
    assert client.post(url, count_request(sku), format="json").status_code == 400


def test_count_and_draft_are_idempotent_and_corrections_versioned(stock):
    (client, _, one, _, _), sku, _ = stock
    data = count_request(sku)
    url = route(one, "inventory/counts/")
    first = client.post(url, data, format="json")
    assert first.status_code == 201
    assert first.data["snapshot"][0]["units"] == 18
    assert client.post(url, data, format="json").data["id"] == first.data["id"]
    data["lines"][0]["sellable"] = 10
    assert client.post(url, data, format="json").status_code == 409
    purchase = create_purchase(first.data["id"])
    assert create_purchase(first.data["id"]).pk == purchase.pk
    correction = {**count_request(sku, sellable=10), "correction_reason": "Recount verified"}
    result = client.post(url, correction, format="json")
    assert result.status_code == 201
    assert result.data["revision"] == 2
    purchase.refresh_from_db()
    assert purchase.count_id == result.data["id"]
    assert purchase.snapshot[0]["units"] == 12
    assert PurchaseDraft.objects.count() == 1


def test_approval_manual_order_inbound_receiving_and_exports(stock):
    (client, _, one, two, _), sku, _ = stock
    result = client.post(route(one, "inventory/counts/"), count_request(sku), format="json")
    draft = client.post(route(one, "inventory/purchases/"), {"count_id": result.data["id"]}).data
    url = route(one, f"inventory/purchases/{draft['id']}/action/")
    assert client.post(url, {"version": 1, "action": "approve"}).status_code == 200
    assert client.post(url, {"version": 2, "action": "mark_ordered"}).status_code == 400
    ordered = client.post(url, {"version": 2, "action": "mark_ordered", "reference": "Manual-123"})
    assert ordered.status_code == 200
    following = client.post(route(one, "inventory/counts/"), count_request(sku, "2026-12-20"), format="json")
    assert following.data["snapshot"][0]["inbound"] == 18
    assert following.data["snapshot"][0]["units"] == 0
    line = ordered.data["lines"][0]
    receipt = {"line_id": line["id"], "units": 18, "idempotency_key": str(uuid4())}
    receive_url = route(one, f"inventory/purchases/{draft['id']}/receive/")
    assert client.post(receive_url, receipt).data["status"] == "received"
    assert client.post(receive_url, receipt).data["lines"][0]["received_units"] == 18
    pdf = client.get(route(one, f"inventory/purchases/{draft['id']}/export/pdf/"))
    assert pdf.content.startswith(b"%PDF")
    sheet = client.get(route(one, f"inventory/purchases/{draft['id']}/export/xlsx/"))
    assert load_workbook(BytesIO(sheet.content)).active.cell(3, 6).value == 18
    assert client.get(route(two, f"inventory/purchases/{draft['id']}/export/pdf/")).status_code == 404
    assert (
        client.post(
            route(one, "inventory/counts/"), {**count_request(sku), "correction_reason": "Change"}, format="json"
        ).status_code
        == 409
    )


def test_employee_can_count_but_cannot_approve(stock):
    (client, _, one, _, member), sku, data = stock
    worker = APIClient()
    login(worker, "worker")
    assert worker.get(route(one, "inventory/skus/")).status_code == 200
    assert worker.post(route(one, "inventory/skus/"), data).status_code == 403
    assert worker.post(route(one, "inventory/counts/"), count_request(sku), format="json").status_code == 201
    assert worker.get(route(one, "inventory/purchases/")).status_code == 403
    assert worker.post(route(one, "inventory/counts/"), count_request(sku), format="json").status_code == 400
    member.department = "housekeeping"
    member.save()
    assert worker.get(route(one, "inventory/skus/")).status_code == 403


def test_export_neutralizes_spreadsheet_formulas():
    from operations.exports import table_export

    result = table_export("Synthetic", ["Name"], [['=HYPERLINK("https://example.invalid")']], "xlsx", "test")
    value = load_workbook(BytesIO(result.content)).active.cell(3, 1)
    assert value.data_type == "s"
    assert value.value.startswith("'=")


def test_monday_job_is_idempotent(stock, monkeypatch):
    from datetime import date
    from operations.tasks import monday_purchase_drafts

    (client, _, one, _, _), sku, _ = stock
    client.post(route(one, "inventory/counts/"), count_request(sku), format="json")
    monkeypatch.setattr("operations.tasks.timezone.localdate", lambda: date(2026, 12, 14))
    assert monday_purchase_drafts() == 1
    assert monday_purchase_drafts() == 1
    assert PurchaseDraft.objects.count() == 1
    assert InventoryCount.objects.count() == 1


def test_detailed_counts_exclude_unsellable_and_export_breakdown(stock):
    (client, _, prop, _, _), sku, _ = stock
    body = count_request(sku)
    body["lines"] = [{"sku_id": sku, "shelf_sellable": 4, "storage_sellable": 3, "expired": 2, "damaged": 1}]
    url = route(prop, "inventory/counts/")
    response = client.post(url, body, format="json")
    assert response.status_code == 201
    row = response.data["snapshot"][0]
    assert row["sellable"] == 7 and row["units"] == 18
    assert row["expired"] == 2 and row["damaged"] == 1
    assert client.post(url, body, format="json").data["id"] == response.data["id"]
    body["lines"][0]["expired"] = 3
    assert client.post(url, body, format="json").status_code == 409
    purchase = create_purchase(response.data["id"])
    result = client.get(route(prop, f"inventory/purchases/{purchase.pk}/export/xlsx/"))
    sheet = load_workbook(BytesIO(result.content)).active
    assert [sheet.cell(3, col).value for col in range(8, 12)] == [4, 3, 2, 1]


@pytest.mark.parametrize(
    "fields",
    [
        {},
        {"shelf_sellable": 1},
        {"shelf_sellable": 1, "storage_sellable": 2, "expired": 0, "damaged": 0, "sellable": 4},
        {"shelf_sellable": 1_000_000, "storage_sellable": 1, "expired": 0, "damaged": 0},
        {"shelf_sellable": 1, "storage_sellable": 2, "expired": -1, "damaged": 0},
    ],
)
def test_detailed_counts_reject_missing_invalid_or_inconsistent_values(stock, fields):
    (client, _, prop, _, _), sku, _ = stock
    body = count_request(sku)
    body["lines"] = [{"sku_id": sku, **fields}]
    assert client.post(route(prop, "inventory/counts/"), body, format="json").status_code == 400
    assert not InventoryCount.objects.exists()
