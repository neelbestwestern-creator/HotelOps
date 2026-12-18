import uuid
from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from core.models import Property


class CalendarEntry(models.Model):
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    location = models.CharField(max_length=200, blank=True)
    department = models.CharField(max_length=30)
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    cancelled = models.BooleanField(default=False)
    version = models.PositiveIntegerField(default=1)
    idempotency_key = models.UUIDField()
    fingerprint = models.CharField(max_length=64)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["property", "created_by", "idempotency_key"], name="calendar_request_unique"
            )
        ]
        indexes = [models.Index(fields=["property", "starts_at", "ends_at"])]


class LibraryFolder(models.Model):
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    name = models.CharField(max_length=100)
    visibility = models.CharField(max_length=20, choices=[("staff", "Property staff"), ("management", "GM only")])

    class Meta:
        constraints = [models.UniqueConstraint(fields=["property", "name"], name="library_folder_unique")]


class LibraryDocument(models.Model):
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    folder = models.ForeignKey(LibraryFolder, on_delete=models.PROTECT)
    title = models.CharField(max_length=200)
    description = models.CharField(max_length=1000, blank=True)
    evidence = models.OneToOneField("Evidence", on_delete=models.PROTECT, related_name="library_document")
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    idempotency_key = models.UUIDField()
    fingerprint = models.CharField(max_length=64)
    archived = models.BooleanField(default=False)
    archive_reason = models.CharField(max_length=1000, blank=True)
    version = models.PositiveIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["property", "uploaded_by", "idempotency_key"], name="library_request_unique"
            )
        ]
        indexes = [models.Index(fields=["property", "folder", "archived"])]


class PropertyPost(models.Model):
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    parent = models.ForeignKey("self", null=True, on_delete=models.PROTECT, related_name="replies")
    body = models.TextField()
    idempotency_key = models.UUIDField()
    work = models.OneToOneField("WorkItem", null=True, on_delete=models.PROTECT)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["property", "author", "idempotency_key"], name="post_request_unique")
        ]
        indexes = [models.Index(fields=["property", "parent", "created_at"])]


class LeaveRequest(models.Model):
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    requester = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    department = models.CharField(max_length=30)
    start_date = models.DateField()
    end_date = models.DateField()
    hours = models.DecimalField(max_digits=4, decimal_places=2, null=True)
    reason = models.CharField(max_length=1000, blank=True)
    status = models.CharField(max_length=20, default="pending")
    version = models.PositiveIntegerField(default=1)
    idempotency_key = models.UUIDField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["property", "requester", "idempotency_key"], name="leave_request_unique")
        ]
        indexes = [models.Index(fields=["property", "status", "start_date"])]


class LeaveDecision(models.Model):
    request = models.ForeignKey(LeaveRequest, on_delete=models.PROTECT, related_name="decisions")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    action = models.CharField(max_length=20)
    note = models.CharField(max_length=1000)
    created_at = models.DateTimeField(auto_now_add=True)


class TemplateVersion(models.Model):
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    key = models.SlugField(max_length=80)
    version = models.PositiveIntegerField()
    title_en = models.CharField(max_length=200)
    title_es = models.CharField(max_length=200)
    department = models.CharField(max_length=30)
    shift = models.CharField(max_length=2, choices=[("AM", "AM"), ("PM", "PM"), ("NA", "NA")])
    effective_from = models.DateField(null=True, blank=True)
    kind = models.CharField(
        max_length=20, default="checklist", choices=[("checklist", "Checklist"), ("quality_walk", "Quality walk")]
    )
    weekdays = models.JSONField(default=list)
    items = models.JSONField(default=list)
    published = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["property", "key", "version"], name="template_version_unique")]

    def save(self, *args, **kwargs):
        if self.pk and type(self).objects.get(pk=self.pk).published:
            raise ValidationError("Published templates are immutable. Create a new version.")
        return super().save(*args, **kwargs)


class Assignment(models.Model):
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    template = models.ForeignKey(TemplateVersion, on_delete=models.PROTECT)
    template_key = models.CharField(max_length=80)
    assignee = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    business_date = models.DateField()
    due_at = models.DateTimeField()
    shift = models.CharField(max_length=2)
    status = models.CharField(max_length=20, default="draft")
    answers = models.JSONField(default=dict)
    waivers = models.JSONField(default=dict)
    version = models.PositiveIntegerField(default=1)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["property", "assignee", "business_date", "shift", "template_key"], name="assignment_unique"
            )
        ]
        indexes = [models.Index(fields=["property", "business_date", "status"])]


class Evidence(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    assignment = models.ForeignKey(Assignment, null=True, on_delete=models.PROTECT, related_name="evidence")
    item_key = models.CharField(max_length=80, blank=True)
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    storage_key = models.CharField(max_length=500)
    mime_type = models.CharField(max_length=100)
    sha256 = models.CharField(max_length=64)
    size = models.PositiveIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)
    work = models.ForeignKey("WorkItem", null=True, on_delete=models.PROTECT, related_name="evidence")
    expense = models.ForeignKey("Expense", null=True, on_delete=models.PROTECT, related_name="evidence")
    chargeback = models.ForeignKey("ChargebackCase", null=True, on_delete=models.PROTECT, related_name="evidence")


class Submission(models.Model):
    assignment = models.ForeignKey(Assignment, on_delete=models.PROTECT, related_name="submissions")
    revision = models.PositiveIntegerField()
    idempotency_key = models.UUIDField()
    expected_version = models.PositiveIntegerField()
    snapshot = models.JSONField()
    submitted_at = models.DateTimeField(auto_now_add=True)
    submitted_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["assignment", "revision"], name="submission_revision_unique"),
            models.UniqueConstraint(fields=["assignment", "idempotency_key"], name="submission_request_unique"),
        ]

    def save(self, *args, **kwargs):
        if self.pk:
            raise ValidationError("Submissions cannot be changed.")
        return super().save(*args, **kwargs)


class Review(models.Model):
    submission = models.ForeignKey(Submission, on_delete=models.PROTECT, related_name="reviews")
    reviewer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    decision = models.CharField(max_length=20)
    reason = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class Handover(models.Model):
    assignment = models.ForeignKey(Assignment, on_delete=models.PROTECT)
    item_key = models.CharField(max_length=80)
    note = models.TextField()
    resolved_at = models.DateTimeField(null=True)
    resolution = models.TextField(blank=True)
    resolved_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.PROTECT)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["assignment", "item_key"], name="handover_item_unique")]


class InventorySKU(models.Model):
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    code = models.CharField(max_length=80)
    name = models.CharField(max_length=200)
    vendor = models.CharField(max_length=200, blank=True)
    target = models.PositiveIntegerField(default=0)
    pack_size = models.PositiveIntegerField(default=1)
    round_to_pack = models.BooleanField(default=True)
    unit_cost = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    active = models.BooleanField(default=True)
    version = models.PositiveIntegerField(default=1)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["property", "code"], name="sku_code_unique"),
            models.CheckConstraint(condition=models.Q(pack_size__gt=0), name="sku_pack_positive"),
            models.CheckConstraint(condition=models.Q(unit_cost__gte=0), name="sku_cost_nonnegative"),
        ]


class InventoryCount(models.Model):
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    business_date = models.DateField()
    revision = models.PositiveIntegerField(default=1)
    submitted_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    idempotency_key = models.UUIDField()
    fingerprint = models.CharField(max_length=64)
    snapshot = models.JSONField()
    correction_reason = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["property", "business_date", "revision"], name="count_revision_unique"),
            models.UniqueConstraint(fields=["property", "idempotency_key"], name="count_request_unique"),
        ]


class PurchaseDraft(models.Model):
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    count = models.ForeignKey(InventoryCount, on_delete=models.PROTECT)
    business_date = models.DateField()
    status = models.CharField(max_length=20, default="draft")
    snapshot = models.JSONField()
    version = models.PositiveIntegerField(default=1)
    order_reference = models.CharField(max_length=200, blank=True)
    approved_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.PROTECT)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["property", "business_date"], name="purchase_week_unique")]


class PurchaseLine(models.Model):
    purchase = models.ForeignKey(PurchaseDraft, on_delete=models.PROTECT, related_name="lines")
    sku = models.ForeignKey(InventorySKU, on_delete=models.PROTECT)
    ordered_units = models.PositiveIntegerField()
    received_units = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["purchase", "sku"], name="purchase_line_unique")]


class Receipt(models.Model):
    line = models.ForeignKey(PurchaseLine, on_delete=models.PROTECT)
    received_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    units = models.PositiveIntegerField()
    discrepancy = models.TextField(blank=True)
    idempotency_key = models.UUIDField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["line", "idempotency_key"], name="receipt_request_unique")]


class Room(models.Model):
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    number = models.CharField(max_length=20)
    room_type = models.CharField(max_length=80)
    floor = models.CharField(max_length=20, blank=True)
    out_of_order = models.BooleanField(default=False)
    readiness = models.CharField(max_length=20, default="dirty")
    version = models.PositiveIntegerField(default=1)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["property", "number"], name="room_number_unique")]


class RoomJob(models.Model):
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    room = models.ForeignKey(Room, null=True, on_delete=models.PROTECT)
    assignee = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    business_date = models.DateField()
    kind = models.CharField(max_length=20)
    status = models.CharField(max_length=20, default="assigned")
    planned_minutes = models.PositiveIntegerField()
    service_requested = models.BooleanField(default=False)
    started_at = models.DateTimeField(null=True)
    completed_at = models.DateTimeField(null=True)
    version = models.PositiveIntegerField(default=1)
    idempotency_key = models.UUIDField()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["property", "idempotency_key"], name="room_job_request_unique"),
            models.UniqueConstraint(fields=["room", "business_date"], name="room_daily_job_unique"),
        ]


class RoomInspection(models.Model):
    job = models.ForeignKey(RoomJob, on_delete=models.PROTECT, related_name="inspections")
    inspector = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    passed = models.BooleanField()
    note = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)


class WorkItem(models.Model):
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    kind = models.CharField(max_length=30)
    department = models.CharField(max_length=30)
    title = models.CharField(max_length=200)
    description = models.TextField()
    room = models.ForeignKey(Room, null=True, on_delete=models.PROTECT)
    equipment = models.CharField(max_length=200, blank=True)
    priority = models.CharField(max_length=20, default="normal")
    assignee = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.PROTECT, related_name="work_assignments"
    )
    reported_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="work_reports")
    due_date = models.DateField()
    status = models.CharField(max_length=20, default="open")
    cost = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    recurrence_days = models.PositiveIntegerField(null=True)
    previous_occurrence = models.OneToOneField(
        "self", null=True, on_delete=models.PROTECT, related_name="next_occurrence"
    )
    version = models.PositiveIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=["property", "status", "due_date"])]


class WorkLog(models.Model):
    work = models.ForeignKey(WorkItem, on_delete=models.PROTECT, related_name="history")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    action = models.CharField(max_length=30)
    note = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class Expense(models.Model):
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    submitted_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    business_date = models.DateField()
    description = models.CharField(max_length=500)
    category = models.CharField(max_length=100)
    gl_code = models.CharField(max_length=50, blank=True)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    currency = models.CharField(max_length=3, default="USD")
    status = models.CharField(max_length=20, default="draft")
    version = models.PositiveIntegerField(default=1)
    external_reference = models.CharField(max_length=200, blank=True)
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.PROTECT, related_name="approved_expenses"
    )


class ExpenseRevision(models.Model):
    expense = models.ForeignKey(Expense, on_delete=models.PROTECT, related_name="revisions")
    snapshot = models.JSONField()
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    action = models.CharField(max_length=30)
    note = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class PaymentException(models.Model):
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    reported_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    kind = models.CharField(max_length=30)
    reference = models.CharField(max_length=100)
    last_four = models.CharField(max_length=4, blank=True)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    currency = models.CharField(max_length=3, default="USD")
    notes = models.TextField()
    status = models.CharField(max_length=20, default="open")
    resolution = models.TextField(blank=True)
    version = models.PositiveIntegerField(default=1)


class ChargebackCase(models.Model):
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    case_reference = models.CharField(max_length=100)
    processor = models.CharField(max_length=100)
    reason_code = models.CharField(max_length=50)
    category = models.CharField(max_length=40)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    currency = models.CharField(max_length=3, default="USD")
    last_four = models.CharField(max_length=4, blank=True)
    reservation_reference = models.CharField(max_length=100)
    deadline = models.DateTimeField()
    assignee = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    response = models.TextField(blank=True)
    waivers = models.JSONField(default=dict)
    status = models.CharField(max_length=20, default="open")
    submission_reference = models.CharField(max_length=200, blank=True)
    outcome = models.CharField(max_length=20, blank=True)
    recovered_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    version = models.PositiveIntegerField(default=1)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["property", "processor", "case_reference"], name="chargeback_case_unique")
        ]


class CaseEvidence(models.Model):
    case = models.ForeignKey(ChargebackCase, on_delete=models.PROTECT, related_name="documents")
    evidence = models.OneToOneField(Evidence, on_delete=models.PROTECT)
    category = models.CharField(max_length=60)
    sequence = models.PositiveIntegerField()

    class Meta:
        constraints = [models.UniqueConstraint(fields=["case", "sequence"], name="case_evidence_sequence")]


class CasePacket(models.Model):
    case = models.OneToOneField(ChargebackCase, on_delete=models.PROTECT, related_name="packet")
    approved_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    snapshot = models.JSONField()
    storage_key = models.CharField(max_length=500)
    sha256 = models.CharField(max_length=64)
    created_at = models.DateTimeField(auto_now_add=True)


class Integration(models.Model):
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    provider = models.CharField(max_length=40)
    dataset = models.CharField(max_length=30)
    manual_enabled = models.BooleanField(default=False)
    mapping = models.JSONField(default=dict)
    mapping_version = models.PositiveIntegerField(default=1)
    cadence_hours = models.PositiveIntegerField(default=24)
    status = models.CharField(max_length=30, default="blocked")
    status_detail = models.CharField(max_length=500, default="Vendor access has not been authorized or verified.")
    last_import_at = models.DateTimeField(null=True)
    version = models.PositiveIntegerField(default=1)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["property", "provider", "dataset"], name="integration_unique")]


class ImportRun(models.Model):
    integration = models.ForeignKey(Integration, on_delete=models.PROTECT, related_name="runs")
    checksum = models.CharField(max_length=64)
    source_time = models.DateTimeField()
    source_reference = models.CharField(max_length=300)
    mapping_version = models.PositiveIntegerField()
    mapping = models.JSONField()
    rows = models.JSONField(default=list)
    errors = models.JSONField(default=list)
    totals = models.JSONField(default=dict)
    status = models.CharField(max_length=20, default="preview")
    correction_reason = models.TextField(blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    created_at = models.DateTimeField(auto_now_add=True)
    committed_at = models.DateTimeField(null=True)


class MetricRecord(models.Model):
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    dataset = models.CharField(max_length=30)
    business_date = models.DateField()
    dimension = models.CharField(max_length=120, default="total")
    payload = models.JSONField()
    source = models.ForeignKey(ImportRun, on_delete=models.PROTECT)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["property", "dataset", "business_date", "dimension"], name="metric_record_unique"
            )
        ]
        indexes = [models.Index(fields=["property", "dataset", "business_date"])]


class Event(models.Model):
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    title = models.CharField(max_length=200)
    start_date = models.DateField()
    end_date = models.DateField()
    venue = models.CharField(max_length=200)
    distance_miles = models.DecimalField(max_digits=7, decimal_places=2)
    source_url = models.URLField(max_length=1000)
    last_checked_at = models.DateTimeField()
    demand = models.CharField(max_length=20)
    rationale = models.TextField()
    historical_notes = models.TextField(blank=True)
    version = models.PositiveIntegerField(default=1)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["property", "source_url", "start_date"], name="event_source_unique")
        ]


class RatePolicy(models.Model):
    property = models.OneToOneField(Property, on_delete=models.PROTECT)
    minimum = models.DecimalField(max_digits=10, decimal_places=2)
    maximum = models.DecimalField(max_digits=10, decimal_places=2)
    currency = models.CharField(max_length=3, default="USD")
    max_age_hours = models.PositiveIntegerField(default=24)
    version = models.PositiveIntegerField(default=1)


class Recommendation(models.Model):
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    business_date = models.DateField()
    room_type = models.CharField(max_length=80)
    snapshot = models.JSONField()
    suggested_rate = models.DecimalField(max_digits=10, decimal_places=2, null=True)
    rationale = models.TextField()
    confidence = models.CharField(max_length=20)
    status = models.CharField(max_length=20, default="review")
    created_at = models.DateTimeField(auto_now_add=True)
    reviewed_at = models.DateTimeField(null=True)
    reviewed_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True)
    review_note = models.TextField(blank=True)


class ReportSnapshot(models.Model):
    company = models.ForeignKey("core.Company", on_delete=models.PROTECT)
    properties = models.ManyToManyField(Property)
    start_date = models.DateField()
    end_date = models.DateField()
    period = models.CharField(max_length=20)
    to_date = models.BooleanField(default=False)
    snapshot = models.JSONField()
    sha256 = models.CharField(max_length=64)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="created_reports")
    created_at = models.DateTimeField(auto_now_add=True)
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="approved_reports", null=True
    )
    approved_at = models.DateTimeField(null=True)


class Notification(models.Model):
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    key = models.CharField(max_length=200)
    kind = models.CharField(max_length=40)
    target = models.CharField(max_length=100)
    message = models.CharField(max_length=500)
    created_at = models.DateTimeField(auto_now_add=True)
    read_at = models.DateTimeField(null=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["property", "user", "key"], name="notification_dedupe")]
        indexes = [models.Index(fields=["property", "user", "read_at"])]


class JobRun(models.Model):
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    kind = models.CharField(max_length=40)
    business_date = models.DateField()
    status = models.CharField(max_length=30, default="pending")
    attempts = models.PositiveIntegerField(default=0)
    detail = models.CharField(max_length=500, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["property", "kind", "business_date"], name="job_dedupe")]


class LinenStock(models.Model):
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    name = models.CharField(max_length=100)
    location = models.CharField(max_length=100)
    clean = models.PositiveIntegerField(default=0)
    soiled = models.PositiveIntegerField(default=0)
    damaged = models.PositiveIntegerField(default=0)
    par = models.PositiveIntegerField()
    version = models.PositiveIntegerField(default=1)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["property", "name", "location"], name="linen_stock_unique")]


class LinenCount(models.Model):
    stock = models.ForeignKey(LinenStock, on_delete=models.PROTECT, related_name="counts")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    clean = models.PositiveIntegerField()
    soiled = models.PositiveIntegerField()
    damaged = models.PositiveIntegerField()
    note = models.CharField(max_length=1000)
    created_at = models.DateTimeField(auto_now_add=True)


class PropertyRule(models.Model):
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    key = models.CharField(max_length=80)
    effective_from = models.DateField()
    version = models.PositiveIntegerField()
    title = models.CharField(max_length=160)
    unit = models.CharField(max_length=20)
    value = models.DecimalField(max_digits=12, decimal_places=4, null=True)
    currency = models.CharField(max_length=3, blank=True)
    applicability = models.TextField()
    source_url = models.URLField(max_length=1000)
    verified_at = models.DateTimeField()
    change_reason = models.CharField(max_length=1000)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["property", "key", "effective_from", "version"], name="property_rule_revision"
            )
        ]
        indexes = [models.Index(fields=["property", "key", "effective_from"])]


class QualityFinding(models.Model):
    assignment = models.ForeignKey(Assignment, on_delete=models.PROTECT, related_name="quality_findings")
    item_key = models.CharField(max_length=80)
    work = models.ForeignKey(WorkItem, on_delete=models.PROTECT)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["assignment", "item_key"], name="walk_item_finding_unique")]


class TrainingCourse(models.Model):
    """Published, immutable lesson content. Corrections are published as a new course."""

    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    title_en = models.CharField(max_length=200)
    title_es = models.CharField(max_length=200)
    lessons = models.JSONField()
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    created_at = models.DateTimeField(auto_now_add=True)
    idempotency_key = models.UUIDField()
    fingerprint = models.CharField(max_length=64)
    archived = models.BooleanField(default=False)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["property", "idempotency_key"], name="course_request_unique")]


class TrainingAssignment(models.Model):
    course = models.ForeignKey(TrainingCourse, on_delete=models.PROTECT, related_name="assignments")
    assignee = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="training")
    assigned_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="training_assigned"
    )
    due_date = models.DateField()
    acknowledged = models.JSONField(default=dict)
    completed_at = models.DateTimeField(null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["course", "assignee"], name="training_person_unique")]
        indexes = [models.Index(fields=["assignee", "completed_at", "due_date"])]
