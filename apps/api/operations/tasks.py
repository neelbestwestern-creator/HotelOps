from datetime import timedelta
from celery import shared_task
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from core.models import Membership, Property
from .models import InventoryCount, Assignment, ChargebackCase, WorkItem, Notification, JobRun
from .inventory import create_purchase


@shared_task(autoretry_for=(OSError,), retry_backoff=True, max_retries=3)
def monday_purchase_drafts():
    today = timezone.localdate()
    if today.weekday() != 0:
        return 0
    sunday = today - timedelta(days=1)
    completed = 0
    for prop in Property.objects.all():
        job, _ = JobRun.objects.get_or_create(property=prop, kind="monday_purchase", business_date=sunday)
        run_job(job.pk)
        job.refresh_from_db()
        completed += job.status == "succeeded"
    return completed


def notify(prop, users, key, kind, target, message):
    permitted = Membership.objects.filter(property_id=prop, user_id__in=users, is_active=True, user__is_active=True)
    for user_id in permitted.values_list("user_id", flat=True):
        Notification.objects.get_or_create(
            property_id=prop,
            user_id=user_id,
            key=key,
            defaults={"kind": kind, "target": str(target), "message": message},
        )


def gm_ids(prop):
    return list(
        Membership.objects.filter(property_id=prop, role="gm", is_active=True, user__is_active=True).values_list(
            "user_id", flat=True
        )
    )


@shared_task
def run_job(job_id):
    with transaction.atomic():
        job = JobRun.objects.select_for_update().get(pk=job_id)
        if job.status in ["succeeded", "running", "dead_letter"]:
            return job.status
        job.attempts += 1
        job.status = "running"
        job.save()
    try:
        if job.kind != "monday_purchase":
            raise ValueError("Unsupported job kind")
        count = (
            InventoryCount.objects.filter(property_id=job.property_id, business_date=job.business_date)
            .order_by("-revision")
            .first()
        )
        if not count:
            job.status, job.detail = "blocked", "Sunday inventory is missing. Submit a verified count, then retry."
            notify(
                job.property_id,
                gm_ids(job.property_id),
                f"missing_inventory:{job.business_date}",
                "inventory_missing",
                job.pk,
                job.detail,
            )
        else:
            create_purchase(count.pk)
            job.status, job.detail = "succeeded", "Purchase draft created or already present. No order was placed."
    except Exception:
        job.status = "dead_letter" if job.attempts >= 4 else "failed"
        job.detail = "Processing failed. Retry is limited to four attempts; inspect worker logs before resetting a dead-letter job."
    job.save(update_fields=["status", "detail", "updated_at"])
    return job.status


@shared_task(autoretry_for=(OSError,), retry_backoff=True, max_retries=3)
def hourly_reminders():
    now, today = timezone.now(), timezone.localdate()
    for assignment in Assignment.objects.filter(due_at__lt=now, status__in=["draft", "returned"]).select_related(
        "template"
    ):
        supervisors = Membership.objects.filter(
            property_id=assignment.property_id,
            role="supervisor",
            department=assignment.template.department,
            is_active=True,
        ).values_list("user_id", flat=True)
        users = [assignment.assignee_id, *gm_ids(assignment.property_id), *supervisors]
        notify(
            assignment.property_id,
            users,
            f"checklist:{assignment.pk}:{assignment.version}",
            "checklist_overdue",
            assignment.pk,
            "An assigned checklist is overdue.",
        )
    for case in ChargebackCase.objects.filter(deadline__lte=now + timedelta(days=3), status__in=["open", "approved"]):
        notify(
            case.property_id,
            [case.assignee_id, *gm_ids(case.property_id)],
            f"chargeback:{case.pk}:{today}",
            "chargeback_due",
            case.pk,
            "A chargeback response deadline is within three days or overdue.",
        )
    for work in WorkItem.objects.filter(due_date__lte=today).exclude(status__in=["closed", "cancelled"]):
        notify(
            work.property_id,
            [work.assignee_id, *gm_ids(work.property_id)],
            f"work:{work.pk}:{today}",
            "work_due",
            work.pk,
            "A work or compliance item is due.",
        )
    for prop in Property.objects.all():
        # Missing assignments are distinct from overdue assigned work.
        if not Assignment.objects.filter(property=prop, business_date=today).exists():
            notify(
                prop.pk,
                gm_ids(prop.pk),
                f"assignments_missing:{today}",
                "assignments_missing",
                today,
                "No checklists have been assigned for this business date. Verify staffing and assignments.",
            )
    for job in JobRun.objects.filter(Q(status="failed") | Q(status="running", updated_at__lt=now - timedelta(hours=1))):
        if job.status == "running":
            job.status = "failed"
            job.save(update_fields=["status"])
        run_job(job.pk)
    return Notification.objects.filter(created_at__date=today).count()
