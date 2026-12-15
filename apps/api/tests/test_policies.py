from datetime import timedelta
import pytest
from django.utils import timezone
from rest_framework.test import APIClient
from operations.models import PropertyRule
from operations.imports import RateInput
from test_team import team as team_fixture
from test_identity import login
from test_checklists import route

team = team_fixture
pytestmark = pytest.mark.django_db


def rule(**overrides):
    return {
        "key": "SYNTHETIC_FEE",
        "effective_from": "2026-01-01",
        "version": 0,
        "title": "Synthetic fixture only",
        "unit": "fixed",
        "value": "2.50",
        "currency": "USD",
        "applicability": "Synthetic rooms only; not an actual hotel policy.",
        "source_url": "https://example.org/policy",
        "verified_at": timezone.now().isoformat(),
        "change_reason": "Synthetic acceptance",
        **overrides,
    }


def test_effective_rules_keep_immutable_corrections_and_future_changes(team):
    client, _, one, _, _ = team
    url = route(one, "policies/")
    first = client.post(url, rule(), format="json")
    assert first.status_code == 201
    assert client.post(url, rule(), format="json").status_code == 409
    assert client.post(url, rule(version=1, value="3.00"), format="json").status_code == 201
    assert client.post(url, rule(effective_from="2027-01-01", value="4.00"), format="json").status_code == 201
    assert client.get(url).data["count"] == 3
    assert client.get(url + "?effective_on=2025-12-31").data["count"] == 0
    assert client.get(url + "?effective_on=2026-12-31").data["results"][0]["value"] == "3.0000"
    assert client.get(url + "?effective_on=2027-01-01").data["results"][0]["value"] == "4.0000"
    assert str(PropertyRule.objects.get(pk=first.data["id"]).value) == "2.5000"
    assert client.get(url + "?effective_on=bad").status_code == 400


def test_property_policy_read_scope_and_gm_write_permission(team):
    client, _, one, two, _ = team
    worker = APIClient()
    login(worker, "worker")
    assert client.post(route(one, "policies/"), rule(), format="json").status_code == 201
    assert worker.get(route(one, "policies/")).data["count"] == 1
    assert worker.post(route(one, "policies/"), rule(), format="json").status_code == 403
    assert worker.get(route(two, "policies/")).status_code == 404


@pytest.mark.parametrize(
    "overrides",
    [
        {"unit": "percent", "value": "101", "currency": ""},
        {"value": None},
        {"unit": "policy"},
        {"currency": ""},
        {"unit": "percent", "value": "5"},
        {"source_url": "http://example.org/policy"},
        {"change_reason": ""},
        {"verified_at": (timezone.now() + timedelta(days=1)).isoformat()},
    ],
)
def test_unverified_or_inconsistent_rules_are_rejected(team, overrides):
    client, _, one, _, _ = team
    assert client.post(route(one, "policies/"), rule(**overrides), format="json").status_code == 400
    assert not PropertyRule.objects.exists()


def test_optional_group_and_corporate_rates_are_not_invented():
    data = {
        "business_date": "2026-12-20",
        "room_type": "King",
        "current_bar": "100",
        "comparable_rate": "110",
        "occupancy": "50",
        "pickup": 1,
        "pace": 0,
        "tax_basis": "excluded",
        "cancellation_basis": "24 hours",
    }
    baseline = RateInput(data=data)
    assert baseline.is_valid(), baseline.errors
    assert "group_rate" not in baseline.validated_data
    enriched = RateInput(
        data={
            **data,
            "group_rate": "95",
            "corporate_rate": "98",
            "comparable_property": "Synthetic comp",
            "comparable_source_url": "https://example.org/rates",
        }
    )
    assert enriched.is_valid(), enriched.errors
    assert str(enriched.validated_data["group_rate"]) == "95.00"
    assert not RateInput(data={**data, "comparable_source_url": "http://example.org"}).is_valid()
