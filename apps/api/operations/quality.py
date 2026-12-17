from datetime import timedelta
from django.utils import timezone
from core.team import log
from .models import Evidence, QualityFinding, WorkItem, WorkLog


def record_findings(assignment, submission, actor):
    """Called under the submission transaction/assignment lock; no duplicate open tasks."""
    for item in assignment.template.items:
        key = item["key"]
        answer = assignment.answers.get(key, {})
        if answer.get("state") != "exception":
            continue
        finding = QualityFinding.objects.select_related("work").filter(assignment=assignment, item_key=key).first()
        if finding and finding.work.status not in ["closed", "cancelled"]:
            attach_finding_photos(assignment, key, finding.work, answer)
            continue
        work = WorkItem.objects.create(
            property=assignment.property,
            kind="compliance",
            department=assignment.template.department,
            title=f"Quality walk: {item['label_en']}"[:200],
            description=f"Walk #{assignment.pk}, item {key}, submission #{submission.pk}: {answer['reason']}",
            reported_by=actor,
            due_date=timezone.localdate() + timedelta(days=1),
        )
        attach_finding_photos(assignment, key, work, answer)
        WorkLog.objects.create(
            work=work, actor=actor, action="created", note="Quality walk finding; manager assigns follow-up."
        )
        QualityFinding.objects.update_or_create(assignment=assignment, item_key=key, defaults={"work": work})
        log(actor, assignment.property, "quality.finding_created", work.pk)


def quality_score(assignment):
    passed = failed = excluded = 0
    for item in assignment.template.items:
        key = item["key"]
        answer = assignment.answers.get(key, {})
        if key in assignment.waivers or answer.get("state") == "na":
            excluded += 1
        elif answer.get("state") == "done":
            passed += 1
        else:
            failed += 1
    return {
        "passed": passed,
        "failed": failed,
        "excluded": excluded,
        "percent": round(100 * passed / (passed + failed), 2) if passed + failed else None,
        "basis": "Pass / (pass + fail); N/A and waived items excluded. Not a brand certification.",
    }


def attach_finding_photos(assignment, key, work, answer):
    for source in Evidence.objects.filter(assignment=assignment, item_key=key, pk__in=answer.get("evidence_ids", [])):
        if not Evidence.objects.filter(work=work, storage_key=source.storage_key).exists():
            Evidence.objects.create(
                property=assignment.property,
                work=work,
                uploaded_by=source.uploaded_by,
                storage_key=source.storage_key,
                mime_type=source.mime_type,
                size=source.size,
                sha256=source.sha256,
            )
