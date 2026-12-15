import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient
from operations.models import ImportRun, MetricRecord
from test_team import team as team_fixture
from test_identity import login
from test_checklists import route

team = team_fixture
pytestmark = pytest.mark.django_db
CSV = b"business_date,available_rooms,sold_rooms,room_revenue\n2026-12-13,82,41,4100.00\n"


def setup_source(team, dataset="performance", **extra):
    client, _, one, _, _ = team
    result = client.post(
        route(one, "integrations/"),
        {"provider": "manual", "dataset": dataset, "manual_enabled": True, **extra},
        format="json",
    )
    assert result.status_code == 201
    return f"integrations/{result.data['id']}/"


def preview(team, base, content=CSV):
    client, _, one, _, _ = team
    return client.post(
        route(one, base + "imports/"),
        {
            "file": SimpleUploadedFile("source.csv", content, "text/csv"),
            "source_time": "2026-12-13T12:00:00Z",
            "source_reference": "Authorized synthetic export",
        },
        format="multipart",
    )


def confirm(team, base, run, reason="", verified=True):
    client, _, one, _, _ = team
    return client.post(
        route(one, base + f"imports/{run['id']}/confirm/"),
        {"checksum": run["checksum"], "source_totals_verified": verified, "correction_reason": reason},
        format="json",
    )


def test_preview_reconcile_commit_replay_and_corrections(team):
    client, _, one, _, _ = team
    base = setup_source(team)
    first = preview(team, base)
    assert first.status_code == 201
    assert first.data["totals"] == {"USD:room_revenue": "4100.00", "USD:available_rooms": "82", "USD:sold_rooms": "41"}
    assert MetricRecord.objects.count() == 0
    assert preview(team, base).data["id"] == first.data["id"]
    assert confirm(team, base, first.data, verified=False).status_code == 400
    assert confirm(team, base, first.data).data["status"] == "committed"
    assert confirm(team, base, first.data).status_code == 200
    assert MetricRecord.objects.count() == 1
    changed = preview(team, base, CSV.replace(b"4100.00", b"4200.00"))
    assert confirm(team, base, changed.data).status_code == 409
    assert MetricRecord.objects.get().payload["room_revenue"] == "4100.00"
    assert confirm(team, base, changed.data, reason="Corrected source total").status_code == 200
    assert MetricRecord.objects.get().payload["room_revenue"] == "4200.00"
    assert ImportRun.objects.get(pk=first.data["id"]).rows[0]["room_revenue"] == "4100.00"
    latest = client.get(route(one, base + "imports/"))
    older = client.get(route(one, base + "imports/?page=2"))
    assert latest.data["count"] == 2 and len(latest.data["results"]) == 1
    assert latest.data["results"][0]["id"] == changed.data["id"]
    assert older.data["results"][0]["id"] == first.data["id"]


def test_invalid_rows_block_entire_import_and_scope(team):
    client, _, one, two, _ = team
    base = setup_source(team)
    result = preview(team, base, CSV + b"2026-12-14,82,83,4000\n")
    assert result.data["status"] == "invalid"
    assert result.data["errors"][0]["line"] == 3
    assert confirm(team, base, result.data).status_code == 409
    assert MetricRecord.objects.count() == 0
    assert client.get(route(two, base + "imports/")).status_code == 404
    worker = APIClient()
    login(worker, "worker")
    assert worker.get(route(one, "integrations/")).status_code == 403
    assert worker.post(route(one, base + f"imports/{result.data['id']}/confirm/"), {}).status_code == 403
    duplicate = preview(team, base, CSV + CSV.splitlines(keepends=True)[1])
    assert duplicate.data["status"] == "invalid"


def test_mapping_version_change_invalidates_preview_and_manual_opt_in(team):
    client, _, one, _, _ = team
    base = setup_source(team, manual_enabled=False)
    assert preview(team, base).status_code == 409
    values = {
        "provider": "manual",
        "dataset": "performance",
        "manual_enabled": True,
        "mapping": {},
        "cadence_hours": 24,
        "version": 1,
    }
    assert client.put(route(one, base), values, format="json").status_code == 200
    result = preview(team, base)
    values.update(
        version=2,
        mapping={
            "business_date": "date",
            "available_rooms": "available",
            "sold_rooms": "sold",
            "room_revenue": "revenue",
        },
    )
    assert client.put(route(one, base), values, format="json").status_code == 200
    assert confirm(team, base, result.data).status_code == 409
    assert client.put(route(one, base), values, format="json").status_code == 409
    mapped = preview(team, base, b"date,available,sold,revenue\n2026-12-13,57,20,2000\n")
    assert confirm(team, base, mapped.data).status_code == 200
    sources = client.get(route(one, "integrations/")).data["results"]
    assert sources[0]["status"] == "manual_only"
    assert "blocked" in sources[0]["status_detail"]
    assert client.get(route(one, "integrations/datasets/")).status_code == 200


@pytest.mark.parametrize(
    "dataset,content,field,value",
    [
        (
            "labor",
            b"business_date,worked_hours,labor_cost,scheduled_hours\n2026-12-13,80,1600,85\n",
            "labor_cost",
            "1600.00",
        ),
        ("str", b"business_date,period_end,mpi,ari,rgi\n2026-12-07,2026-12-13,105,99,103.95\n", "rgi", "103.95"),
        ("scores", b"business_date,dimension,score,scale_max\n2026-12-13,guest_love,89,100\n", "score", "89.000"),
        (
            "rates",
            b"business_date,room_type,current_bar,comparable_rate,occupancy,pickup,pace,tax_basis,cancellation_basis\n2026-12-20,King,150,170,80,10,5,excluded,24 hours\n",
            "dimension",
            "King",
        ),
    ],
)
def test_provider_independent_datasets(team, dataset, content, field, value):
    base = setup_source(team, dataset)
    result = preview(team, base, content)
    assert result.data["errors"] == []
    assert confirm(team, base, result.data).status_code == 200
    assert MetricRecord.objects.get().payload[field] == value
