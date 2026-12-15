from datetime import timedelta
from decimal import Decimal
from io import BytesIO
import pytest
from django.utils import timezone
from openpyxl import load_workbook
from rest_framework.test import APIClient
from operations.models import Integration, ImportRun, MetricRecord, RatePolicy, Recommendation, ReportSnapshot
from operations.reports import metrics
from operations.revenue import recommend
from test_team import team as team_fixture
from test_checklists import route
from test_identity import login

team = team_fixture
pytestmark = pytest.mark.django_db


def source(prop, user, dataset, rows, age=0):
    integration, _ = Integration.objects.get_or_create(property=prop, provider="manual", dataset=dataset)
    run = ImportRun.objects.create(
        integration=integration,
        checksum="a" * 64,
        source_time=timezone.now() - timedelta(hours=age),
        source_reference="Synthetic authorized source",
        mapping_version=1,
        mapping={},
        rows=rows,
        status="committed",
        created_by=user,
    )
    for row in rows:
        MetricRecord.objects.update_or_create(
            property=prop,
            dataset=dataset,
            business_date=row["business_date"],
            dimension=row.get("dimension", "total"),
            defaults={"payload": row, "source": run},
        )
    return run


def report_data(*props):
    return {
        "property_ids": [str(p.pk) for p in props],
        "start_date": "2026-11-01",
        "end_date": "2026-11-30",
        "period": "monthly",
        "executive_summary": "Recorded source performance",
        "action_plan": "Review missing days",
    }


def performance(sold, available, revenue):
    return {
        "business_date": "2026-11-01",
        "dimension": "total",
        "currency": "USD",
        "sold_rooms": sold,
        "available_rooms": available,
        "room_revenue": str(revenue),
    }


def test_weighted_portfolio_missing_days_snapshot_and_exports(team):
    client, user, one, two, _ = team
    source(one, user, "performance", [performance(41, 82, 4100)])
    source(two, user, "performance", [performance(57, 57, 11400)])
    result = client.post(route(one, "reports/"), report_data(one, two), format="json")
    assert result.status_code == 201
    snap = result.data["snapshot"]
    assert snap["portfolio"]["USD"]["occupancy_percent"] == "70.50"
    assert snap["portfolio"]["USD"]["adr"] == "158.16"
    assert snap["portfolio"]["USD"]["revpar"] == "111.51"
    assert len(snap["properties"][0]["missing_performance_dates"]) == 29
    assert snap["portfolio"]["USD"]["budget_revenue"] is None
    pk = result.data["id"]
    source(one, user, "performance", [performance(82, 82, 8200)])
    assert ReportSnapshot.objects.get(pk=pk).snapshot == snap
    pdf = client.get(route(one, f"reports/{pk}/export/pdf/"))
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")
    spreadsheet = client.get(route(one, f"reports/{pk}/export/xlsx/"))
    assert spreadsheet.status_code == 200
    workbook = load_workbook(BytesIO(spreadsheet.content))
    assert any(row[1:] == ("occupancy_percent", "70.50") for row in workbook.active.iter_rows(values_only=True))
    assert client.post(route(one, f"reports/{pk}/approve/")).data["approved_at"]
    assert client.post(route(one, f"reports/{pk}/approve/")).status_code == 200
    worker = APIClient()
    login(worker, "worker")
    assert worker.get(route(one, f"reports/{pk}/export/pdf/")).status_code == 403


def test_report_archive_uses_bounded_pages(team):
    client, _, one, two, _ = team
    for _ in range(6):
        assert client.post(route(one, "reports/"), report_data(one, two), format="json").status_code == 201
    first = client.get(route(one, "reports/"))
    second = client.get(route(one, "reports/?page=2"))
    assert first.data["count"] == 6
    assert len(first.data["results"]) == 5
    assert len(second.data["results"]) == 1
    assert not {row["id"] for row in first.data["results"]} & {row["id"] for row in second.data["results"]}


def test_zero_denominators_comparator_pairing_and_dates(team):
    values = metrics([performance(0, 0, 0)])
    assert values["occupancy_percent"] is None and values["adr"] is None
    assert metrics([])["room_revenue"] is None
    values = metrics([{**performance(1, 2, 100), "budget_revenue": "80"}, performance(1, 2, 200)])
    assert values["budget_revenue_variance"] == "20"
    assert values["budget_revenue_days"] == 1
    client, _, one, _, _ = team
    data = report_data(one)
    assert client.post(route(one, "reports/"), {**data, "end_date": "2026-11-29"}, format="json").status_code == 400
    today = timezone.localdate()
    current = {**data, "start_date": today.replace(day=1).isoformat(), "end_date": today.isoformat(), "to_date": True}
    assert client.post(route(one, "reports/"), current, format="json").status_code == 201
    assert (
        client.post(
            route(one, "reports/"), {**data, "property_ids": [str(one.pk), str(one.pk)]}, format="json"
        ).status_code
        == 400
    )


def test_combined_report_requires_all_memberships_and_integrity(team):
    client, gm, one, two, _ = team
    result = client.post(route(one, "reports/"), report_data(one, two), format="json")
    pk = result.data["id"]
    membership = gm.memberships.get(property=two)
    membership.is_active = False
    membership.save()
    assert client.get(route(one, "reports/")).data["count"] == 0
    assert client.get(route(one, f"reports/{pk}/export/pdf/")).status_code == 403
    assert client.post(route(one, "reports/"), report_data(one, two), format="json").status_code == 403
    membership.is_active = True
    membership.save()
    report = ReportSnapshot.objects.get(pk=pk)
    report.sha256 = "bad"
    report.save()
    assert client.get(route(one, f"reports/{pk}/export/pdf/")).status_code == 409


def rate_payload():
    return {
        "business_date": "2026-12-20",
        "dimension": "King",
        "room_type": "King",
        "currency": "USD",
        "current_bar": "100",
        "comparable_rate": "200",
        "occupancy": "90",
        "pickup": 10,
        "pace": 5,
        "tax_basis": "excluded",
        "cancellation_basis": "24 hours",
    }


def test_rate_bounds_freshness_and_review_only(team):
    client, user, one, two, _ = team
    base = "revenue/"
    data = {"business_date": "2026-12-20", "room_type": "King"}
    result = client.post(route(one, base + "recommendations/"), data)
    assert result.data["status"] == "suppressed" and result.data["suggested_rate"] is None
    policy = {"minimum": "110", "maximum": "140", "currency": "USD", "max_age_hours": 24, "version": 0}
    assert client.put(route(one, base + "policy/"), policy).status_code == 200
    assert client.put(route(one, base + "policy/"), policy).status_code == 409
    source(one, user, "rates", [rate_payload()])
    result = client.post(route(one, base + "recommendations/"), data)
    assert result.data["suggested_rate"] == "140.00"
    pk = result.data["id"]
    url = route(one, base + f"recommendations/{pk}/review/")
    assert (
        client.post(url, {"action": "approve", "note": "Comparable basis verified"}).data["status"]
        == "approved_review_only"
    )
    assert client.post(url, {"action": "approve", "note": "Again"}).status_code == 409
    assert (
        client.post(
            route(two, base + f"recommendations/{pk}/review/"), {"action": "approve", "note": "Wrong hotel"}
        ).status_code
        == 404
    )
    another = client.post(route(one, base + "recommendations/"), data)
    source(one, user, "rates", [rate_payload()], age=25)
    assert (
        client.post(
            route(one, base + f"recommendations/{another.data['id']}/review/"), {"action": "approve", "note": "Too old"}
        ).status_code
        == 409
    )
    assert client.post(route(one, base + "recommendations/"), data).data["status"] == "suppressed"
    assert Recommendation.objects.filter(status="approved_review_only").count() == 1
    assert client.get(route(one, "metrics/?dataset=rates&start=2026-12-01&end=2026-12-31")).data["count"] == 1


def test_rate_formula_low_occupancy_and_currency_mismatch(team):
    _, user, one, _, _ = team
    policy = RatePolicy.objects.create(property=one, minimum=Decimal("50"), maximum=Decimal("300"))
    source(one, user, "rates", [{**rate_payload(), "occupancy": "20", "pace": -10}])
    record = MetricRecord.objects.select_related("source").get()
    assert recommend(policy, record)[0] == Decimal("142.50")
    record.payload["currency"] = "EUR"
    assert recommend(policy, record)[0] is None


def test_event_source_deduplication_and_edit_version(team):
    client, _, one, two, _ = team
    data = {
        "title": "Synthetic convention",
        "start_date": "2026-12-20",
        "end_date": "2026-12-21",
        "venue": "Test venue",
        "distance_miles": "2.5",
        "source_url": "https://example.invalid/event",
        "last_checked_at": timezone.now().isoformat(),
        "demand": "unknown",
        "rationale": "Attendance has not been confirmed",
    }
    result = client.post(route(one, "events/"), data)
    assert result.status_code == 201
    assert client.post(route(one, "events/"), data).status_code == 409
    url = route(one, f"events/{result.data['id']}/")
    assert client.put(url, {**data, "title": "Verified convention", "version": 1}).status_code == 200
    assert client.put(url, {**data, "version": 1}).status_code == 409
    assert client.put(route(two, f"events/{result.data['id']}/"), {**data, "version": 2}).status_code == 404
    assert client.post(route(one, "events/"), {**data, "source_url": "http://example.invalid/other"}).status_code == 400
