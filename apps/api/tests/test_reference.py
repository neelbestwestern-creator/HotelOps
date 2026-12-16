from datetime import date
import json
from io import StringIO
import pytest
from django.core.management import call_command
from operations.models import TemplateVersion
from operations.reference import inspect_reference, reference_templates
from test_team import team as team_fixture
from test_checklists import route

team = team_fixture
pytestmark = pytest.mark.django_db


def reference(tmp_path):
    path = tmp_path / "frontdesk.py"
    path.write_text(
        "TEMPLATES={'AM':['Review handover'],'PM':['Check lobby'],'NA':['Security round including garage']}\nADDITIONS={'AM':[],'PM':[],'NA':['Restock market nightly']}\nSUNDAY_TASK='Sunday inventory'\nraise RuntimeError('This must never execute')\n",
        encoding="utf-8",
    )
    return path


def test_reference_is_read_as_data_and_drafts_are_idempotent(team, tmp_path):
    client, gm, one, _, _ = team
    one.code = "HIE"
    one.save()
    path = reference(tmp_path)
    rows = reference_templates(path, "SSP")
    assert rows[2]["items"][0]["label_en"] == "Security round"
    assert rows[3]["weekdays"] == [6]
    assert rows[3]["items"][-1]["inventory_required"]
    output = StringIO()
    call_command("import_reference_templates", str(path), code="HIE", stdout=output)
    assert TemplateVersion.objects.count() == 0
    options = {"code": "HIE", "property": str(one.pk), "actor": gm.username, "apply": True, "stdout": StringIO()}
    call_command("import_reference_templates", str(path), **options)
    call_command("import_reference_templates", str(path), **options)
    assert TemplateVersion.objects.count() == 4
    template = TemplateVersion.objects.first()
    assert all(row.effective_from == date(2026, 12, 13) for row in TemplateVersion.objects.all())
    assert not template.published
    assert client.post(route(one, f"templates/{template.pk}/publish/")).status_code == 400


def test_reference_audit_counts_without_identity_disclosure(tmp_path):
    reference(tmp_path)
    config = tmp_path / "configuration"
    config.mkdir()
    (config / "one.json").write_text(json.dumps({"rooms": ["101", "102"], "employees": [{"username": "synthetic-a"}]}))
    (config / "two.json").write_text(
        json.dumps({"rooms": ["201"], "employees": [{"username": "synthetic-a"}, {"username": "synthetic-b"}]})
    )
    result = inspect_reference(tmp_path)
    assert result["unique_proposed_identities"] == 2
    assert result["properties"]["one"]["proposed_rooms"] == 2
    assert "synthetic-a" not in json.dumps(result)
    assert result["databases"] == []


def test_department_starters_are_unpublished_and_repeatable(team):
    client, _, one, _, _ = team
    for _ in range(2):
        response = client.post(route(one, "templates/starter-drafts/"))
        assert response.status_code == 201
    rows = TemplateVersion.objects.all()
    assert rows.count() == 2
    assert {row.department for row in rows} == {"breakfast", "laundry"}
    assert all(not row.published and all(item["label_es"] for item in row.items) for row in rows)


def test_reference_audit_execution_mapping_and_restock_photos(tmp_path):
    path = tmp_path / "frontdesk.py"
    path.write_text(
        "TEMPLATES={'AM':['AM'],'PM':['PM'],'NA':['Run night audit and verify reports','Restock market on Tuesday night if applicable','Complete security round including garage']}\nADDITIONS={'AM':[],'PM':[],'NA':['Run audit at scheduled 3 AM and confirm business date rollover']}\nSUNDAY_TASK='Sunday inventory'\n"
    )
    rows = reference_templates(path, "HIE")
    items = rows[2]["items"]
    assert items[0]["key"] == "task-001"
    assert items[0]["label_en"].startswith("Verify night audit results")
    assert "do not run the audit again" in items[0]["label_en"]
    assert items[3]["label_en"].startswith("Run audit at scheduled 3 AM")
    assert items[1]["photo_required"]
    assert items[2]["photo_required"]
    assert "garage" in items[2]["label_en"]
    assert "garage" not in reference_templates(path, "SSP")[2]["items"][2]["label_en"]
