from datetime import timedelta
from celery import shared_task
from django.utils import timezone
from .models import InventoryCount
from .inventory import create_purchase


@shared_task(autoretry_for=(OSError,), retry_backoff=True, max_retries=3)
def monday_purchase_drafts():
    today = timezone.localdate()
    if today.weekday() != 0:
        return 0
    sunday = today - timedelta(days=1)
    property_ids = InventoryCount.objects.filter(business_date=sunday).values_list("property_id", flat=True).distinct()
    for property_id in property_ids:
        count = (
            InventoryCount.objects.filter(property_id=property_id, business_date=sunday).order_by("-revision").first()
        )
        create_purchase(count.pk)
    return len(property_ids)
