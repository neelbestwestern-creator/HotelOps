import uuid
from django.contrib.auth.models import AbstractUser
from django.core.exceptions import ValidationError
from django.db import models, transaction
from django.db.models.functions import Lower


class User(AbstractUser):
    email = models.EmailField(unique=True)
    language = models.CharField(max_length=2, choices=[("en", "English"), ("es", "Español")], default="en")
    must_change_password = models.BooleanField(default=False)
    temporary_expires_at = models.DateTimeField(null=True, blank=True)
    temporary_used_at = models.DateTimeField(null=True, blank=True)

    def save(self, *args, **kwargs):
        self.username = self.username.strip().lower()
        self.email = self.email.strip().lower()
        return super().save(*args, **kwargs)

    class Meta:
        constraints = [
            models.UniqueConstraint(Lower("email"), name="user_email_case_unique"),
            models.UniqueConstraint(Lower("username"), name="user_id_case_unique"),
        ]


class Company(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=160)


class Property(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    company = models.ForeignKey(Company, on_delete=models.PROTECT)
    code = models.CharField(max_length=20)
    name = models.CharField(max_length=160)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["company", "code"], name="company_property_code")]
        permissions = [
            ("review_operations", "Review property operations"),
            ("manage_team", "Manage property team"),
            ("view_portfolio", "View property in portfolio"),
        ]


class MembershipQuerySet(models.QuerySet):
    def update(self, **kwargs):
        raise ValidationError("Use membership.save() to synchronize permissions.")

    def bulk_create(self, *args, **kwargs):
        raise ValidationError("Use membership.save() to synchronize permissions.")

    def bulk_update(self, *args, **kwargs):
        raise ValidationError("Use membership.save() to synchronize permissions.")


class Membership(models.Model):
    objects = MembershipQuerySet.as_manager()

    class Role(models.TextChoices):
        GM = "gm", "General manager"
        SUPERVISOR = "supervisor", "Supervisor"
        EMPLOYEE = "employee", "Employee"

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="memberships")
    property = models.ForeignKey(Property, on_delete=models.PROTECT)
    role = models.CharField(max_length=20, choices=Role.choices)
    is_active = models.BooleanField(default=True)
    department = models.CharField(
        max_length=30,
        default="front_desk",
        choices=[
            (name, name.replace("_", " ").title())
            for name in [
                "front_desk",
                "night_audit",
                "housekeeping",
                "maintenance",
                "breakfast",
                "laundry",
                "accounting",
            ]
        ],
    )
    version = models.PositiveIntegerField(default=1)

    def save(self, *args, **kwargs):
        with transaction.atomic():
            if self.pk:
                previous = type(self).objects.select_for_update().get(pk=self.pk)
                if (previous.user_id, previous.property_id) != (self.user_id, self.property_id):
                    raise ValidationError("Create a new membership to change its user or property.")
            self.full_clean()
            return super().save(*args, **kwargs)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["user", "property"], name="user_property_membership")]


class AuditEvent(models.Model):
    actor = models.ForeignKey(User, null=True, on_delete=models.SET_NULL)
    property = models.ForeignKey(Property, null=True, on_delete=models.PROTECT)
    action = models.CharField(max_length=80)
    target = models.CharField(max_length=160, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)


class LoginSession(models.Model):
    """Revoke a browser's JWT family immediately, including unexpired access tokens."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    expires_at = models.DateTimeField(db_index=True)
    revoked = models.BooleanField(default=False)
