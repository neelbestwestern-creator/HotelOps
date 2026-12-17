from uuid import uuid4
import pytest
from operations.models import Assignment, Evidence, QualityFinding, Submission, WorkItem
from operations.quality import record_findings
from test_checklists import checklist as checklist_fixture, route, answer, submit
from test_team import team as team_fixture

team = team_fixture
checklist = checklist_fixture
pytestmark = pytest.mark.django_db


def test_quality_submission_scores_and_creates_idempotent_followup(checklist):
    (client, _, prop, other, member), worker, aid, tid = checklist
    from operations.models import TemplateVersion

    # Test fixture conversion only; the product creates a new immutable template version.
    TemplateVersion.objects.filter(pk=tid).update(kind="quality_walk")
    evidence = Evidence.objects.create(
        property=prop,
        assignment_id=aid,
        item_key="rounds",
        uploaded_by=member.user,
        storage_key="synthetic/round.jpg",
        mime_type="image/jpeg",
        size=3,
        sha256="a" * 64,
    )
    assert answer(worker, prop, aid, "exception", "Exit light failed", [str(evidence.pk)]).status_code == 200
    key = uuid4()
    first = submit(worker, prop, aid, key=key)
    assert first.status_code == 200
    assert first.data["snapshot"]["quality_score"]["percent"] == 0
    task = WorkItem.objects.get()
    assert task.kind == "compliance" and task.reported_by_id == member.user_id
    assert task.evidence.get().storage_key == evidence.storage_key
    assert submit(worker, prop, aid, key=key).data["id"] == first.data["id"]
    assert WorkItem.objects.count() == 1
    assignment = Assignment.objects.get(pk=aid)
    record_findings(assignment, Submission.objects.get(pk=first.data["id"]), member.user)
    assert WorkItem.objects.count() == 1 and task.evidence.count() == 1
    task.status = "closed"
    task.save()
    record_findings(assignment, Submission.objects.get(pk=first.data["id"]), member.user)
    assert WorkItem.objects.count() == 2
    assert QualityFinding.objects.get().work_id != task.pk
    result = worker.get(route(prop, f"checklists/{aid}/"))
    assert result.data["quality_findings"][0]["work_id"] == QualityFinding.objects.get().work_id
    assert worker.get(route(other, f"checklists/{aid}/")).status_code in [403, 404]
    assert client.get(route(prop, "checklists/?kind=quality_walk")).data["count"] == 1
    assert client.get(route(prop, "templates/?kind=quality_walk")).data["count"] == 1
    assert client.get(route(prop, "checklists/?kind=checklist")).data["count"] == 0


@pytest.mark.parametrize("state,waived,expected", [("done", False, 100), ("na", False, None), ("done", True, None)])
def test_quality_score_excludes_na_and_waivers(checklist, state, waived, expected):
    (_, _, prop, _, member), worker, aid, tid = checklist
    from operations.models import TemplateVersion

    TemplateVersion.objects.filter(pk=tid).update(kind="quality_walk")
    if waived:
        Assignment.objects.filter(pk=aid).update(waivers={"rounds": {"reason": "GM exemption"}})
    assert answer(worker, prop, aid, state, "Not applicable" if state == "na" else "").status_code == 200
    result = submit(worker, prop, aid)
    assert result.status_code == 200
    assert result.data["snapshot"]["quality_score"]["percent"] == expected
    assert not WorkItem.objects.exists()
