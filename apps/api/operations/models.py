import uuid
from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from core.models import Property


class TemplateVersion(models.Model):
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    key = models.SlugField(max_length=80)
    version = models.PositiveIntegerField()
    title_en = models.CharField(max_length=200)
    title_es = models.CharField(max_length=200)
    department = models.CharField(max_length=30)
    shift = models.CharField(max_length=2, choices=[("AM", "AM"), ("PM", "PM"), ("NA", "NA")])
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
