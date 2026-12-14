import secrets
from datetime import timedelta
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema, extend_schema_field
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.generics import ListAPIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from .models import AuditEvent, LoginSession, Membership, Property, User
from .permissions import membership_for


class Conflict(ValidationError):
    status_code = 409


def log(actor, prop, action, target):
    AuditEvent.objects.create(actor=actor, property=prop, action=action, target=str(target))


def managed_properties(user):
    return [
        m.property_id
        for m in user.memberships.filter(is_active=True, role="gm")
        if user.has_perm("core.manage_team", m.property)
    ]


def require_full_control(actor, target):
    memberships = target.memberships.all()
    permitted = set(managed_properties(actor))
    if not memberships.exists() or any(m.property_id not in permitted for m in memberships):
        raise PermissionDenied("All of this identity’s property assignments must be under your management.")
    if target.is_superuser or target.is_staff:
        raise PermissionDenied("Support administrator accounts are managed separately.")


def protect_last_gm(membership, role, active):
    if membership.role == "gm" and membership.is_active and membership.user.is_active and (role != "gm" or not active):
        if (
            not Membership.objects.filter(property=membership.property, role="gm", is_active=True, user__is_active=True)
            .exclude(pk=membership.pk)
            .exists()
        ):
            raise ValidationError("At least one active GM must remain for this property.")


def issue_temporary(user):
    password = secrets.token_urlsafe(24)
    user.set_password(password)
    user.must_change_password = True
    user.temporary_expires_at = timezone.now() + timedelta(hours=24)
    user.temporary_used_at = None
    user.save()
    LoginSession.objects.filter(user=user).update(revoked=True)
    return password


class TeamAssignmentOutput(serializers.Serializer):
    property_id = serializers.UUIDField()
    code = serializers.CharField()
    role = serializers.CharField()
    department = serializers.CharField()
    is_active = serializers.BooleanField()


class TeamOutput(serializers.ModelSerializer):
    version = serializers.IntegerField(read_only=True, min_value=1, max_value=2147483647)
    username = serializers.CharField(source="user.username", read_only=True)
    email = serializers.EmailField(source="user.email", read_only=True)
    name = serializers.CharField(source="user.get_full_name", read_only=True)
    user_id = serializers.IntegerField(read_only=True)
    account_active = serializers.BooleanField(source="user.is_active", read_only=True)
    language = serializers.CharField(source="user.language", read_only=True)
    must_change_password = serializers.BooleanField(source="user.must_change_password", read_only=True)
    first_name = serializers.CharField(source="user.first_name", read_only=True)
    last_name = serializers.CharField(source="user.last_name", read_only=True)
    assignments = serializers.SerializerMethodField()

    @extend_schema_field(TeamAssignmentOutput(many=True))
    def get_assignments(self, obj):
        allowed = self.context.get("managed_ids", [obj.property_id])
        return [
            {
                "property_id": str(member.property_id),
                "code": member.property.code,
                "role": member.role,
                "department": member.department,
                "is_active": member.is_active,
            }
            for member in obj.user.memberships.all()
            if member.property_id in allowed
        ]

    class Meta:
        model = Membership
        fields = [
            "id",
            "user_id",
            "username",
            "email",
            "name",
            "language",
            "role",
            "department",
            "is_active",
            "account_active",
            "version",
            "must_change_password",
            "first_name",
            "last_name",
            "assignments",
        ]


class TeamCreateInput(serializers.Serializer):
    username = serializers.RegexField(r"^[a-zA-Z0-9._-]{3,150}$")
    email = serializers.EmailField()
    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")
    language = serializers.ChoiceField(choices=["en", "es"], default="en")
    role = serializers.ChoiceField(choices=Membership.Role.choices)
    department = serializers.ChoiceField(choices=Membership._meta.get_field("department").choices)
    property_ids = serializers.ListField(child=serializers.UUIDField(), min_length=1, max_length=20)


class TemporaryOutput(serializers.Serializer):
    temporary_password = serializers.CharField(required=False)
    expires_at = serializers.DateTimeField(required=False)


class TeamListView(ListAPIView):
    serializer_class = TeamOutput

    def get_serializer_context(self):
        return {**super().get_serializer_context(), "managed_ids": managed_properties(self.request.user)}

    def get_queryset(self):
        membership_for(self.request.user, self.kwargs["property_id"], "manage_team")
        rows = (
            Membership.objects.filter(property_id=self.kwargs["property_id"])
            .select_related("user")
            .prefetch_related("user__memberships__property")
            .order_by("user__username")
        )
        search = self.request.query_params.get("search", "")[:150]
        if search:
            rows = rows.filter(
                Q(user__username__icontains=search)
                | Q(user__first_name__icontains=search)
                | Q(user__last_name__icontains=search)
                | Q(user__email__icontains=search)
            )
        for field in ["role", "department"]:
            if self.request.query_params.get(field):
                rows = rows.filter(**{field: self.request.query_params[field]})
        if self.request.query_params.get("active") in ["true", "false"]:
            rows = rows.filter(is_active=self.request.query_params["active"] == "true")
        return rows

    @extend_schema(request=TeamCreateInput, responses={201: TemporaryOutput})
    def post(self, request, property_id):
        membership_for(request.user, property_id, "manage_team")
        data = TeamCreateInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        ids = set(values.pop("property_ids"))
        if property_id not in ids or not ids.issubset(set(managed_properties(request.user))):
            raise PermissionDenied("Every assignment must be a property you manage.")
        if Property.objects.filter(pk__in=ids).values("company_id").distinct().count() != 1:
            raise ValidationError("Create assignments within one company.")
        try:
            with transaction.atomic():
                list(Property.objects.select_for_update().filter(pk__in=ids).order_by("pk"))
                role, department = values.pop("role"), values.pop("department")
                user = User(**values)
                password = issue_temporary(user)
                for prop in Property.objects.filter(pk__in=ids):
                    Membership.objects.create(user=user, property=prop, role=role, department=department)
                    log(request.user, prop, "team.created", user.pk)
        except IntegrityError as exc:
            raise ValidationError("The user ID or email is already in use.") from exc
        response = Response({"temporary_password": password, "expires_at": user.temporary_expires_at}, status=201)
        response["Cache-Control"] = "no-store"
        return response


class TeamUpdateInput(serializers.Serializer):
    version = serializers.IntegerField(min_value=1)
    role = serializers.ChoiceField(choices=Membership.Role.choices)
    department = serializers.ChoiceField(choices=Membership._meta.get_field("department").choices)
    is_active = serializers.BooleanField()


class TeamDetailView(APIView):
    @extend_schema(request=TeamUpdateInput, responses=TeamOutput)
    @transaction.atomic
    def patch(self, request, property_id, pk):
        membership_for(request.user, property_id, "manage_team")
        Property.objects.select_for_update().get(pk=property_id)
        member = get_object_or_404(
            Membership.objects.select_for_update().select_related("user"), pk=pk, property_id=property_id
        )
        data = TeamUpdateInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        if member.version != values.pop("version"):
            raise Conflict("This record changed. Reload before saving.")
        protect_last_gm(member, values["role"], values["is_active"])
        for key, value in values.items():
            setattr(member, key, value)
        member.version += 1
        member.save()
        log(request.user, member.property, "team.membership_changed", member.user_id)
        return Response(TeamOutput(member).data)


class TeamActionInput(serializers.Serializer):
    action = serializers.ChoiceField(choices=["reset_password", "revoke_sessions", "deactivate", "reactivate"])


class TeamActionView(APIView):
    @extend_schema(request=TeamActionInput, responses=TemporaryOutput)
    @transaction.atomic
    def post(self, request, property_id, pk):
        membership_for(request.user, property_id, "manage_team")
        member = get_object_or_404(
            Membership.objects.select_related("user", "property"), pk=pk, property_id=property_id
        )
        props = list(Property.objects.select_for_update().filter(membership__user_id=member.user_id).order_by("pk"))
        target = User.objects.select_for_update().get(pk=member.user_id)
        require_full_control(request.user, target)
        data = TeamActionInput(data=request.data)
        data.is_valid(raise_exception=True)
        action = data.validated_data["action"]
        if action == "deactivate":
            for membership in target.memberships.select_related("user", "property"):
                protect_last_gm(membership, membership.role, False)
            target.is_active = False
            target.save()
        elif action == "reactivate":
            target.is_active = True
            target.save()
        result = {}
        if action == "reset_password":
            result = {"temporary_password": issue_temporary(target), "expires_at": target.temporary_expires_at}
        else:
            LoginSession.objects.filter(user=target).update(revoked=True)
        for prop in props:
            log(request.user, prop, f"team.{action}", target.pk)
        response = Response(result)
        response["Cache-Control"] = "no-store"
        return response


class ExistingAssignmentInput(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    role = serializers.ChoiceField(choices=Membership.Role.choices)
    department = serializers.ChoiceField(choices=Membership._meta.get_field("department").choices)


class ExistingAssignmentView(APIView):
    @extend_schema(request=ExistingAssignmentInput, responses={201: TeamOutput})
    @transaction.atomic
    def post(self, request, property_id):
        member = membership_for(request.user, property_id, "manage_team")
        data = ExistingAssignmentInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        target = get_object_or_404(User, username=values["username"].strip().lower())
        ids = set(target.memberships.values_list("property_id", flat=True)) | {member.property_id}
        list(Property.objects.select_for_update().filter(pk__in=ids).order_by("pk"))
        target = User.objects.select_for_update().get(pk=target.pk)
        require_full_control(request.user, target)
        if target.memberships.exclude(property__company=member.property.company).exists():
            raise PermissionDenied("An identity cannot be transferred across companies through hotel administration.")
        if target.memberships.filter(property_id=property_id).exists():
            raise Conflict("This employee already has an assignment here. Edit that assignment instead.")
        row = Membership.objects.create(
            user=target, property=member.property, role=values["role"], department=values["department"]
        )
        log(request.user, member.property, "team.assignment_added", target.pk)
        return Response(TeamOutput(row).data, status=201)


class ProfileInput(serializers.Serializer):
    version = serializers.IntegerField(min_value=1)
    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(max_length=150, allow_blank=True)
    email = serializers.EmailField()
    language = serializers.ChoiceField(choices=["en", "es"])


class ProfileView(APIView):
    @extend_schema(request=ProfileInput, responses=TeamOutput)
    @transaction.atomic
    def put(self, request, property_id, pk):
        membership_for(request.user, property_id, "manage_team")
        member = get_object_or_404(Membership, pk=pk, property_id=property_id)
        props = list(Property.objects.select_for_update().filter(membership__user_id=member.user_id).order_by("pk"))
        target = User.objects.select_for_update().get(pk=member.user_id)
        require_full_control(request.user, target)
        data = ProfileInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        member.refresh_from_db()
        if values.pop("version") != member.version:
            raise Conflict("This employee changed. Reload before editing.")
        values["email"] = values["email"].strip().lower()
        for key, value in values.items():
            setattr(target, key, value)
        try:
            with transaction.atomic():
                target.save()
        except IntegrityError as exc:
            raise Conflict("That email address already belongs to another identity.") from exc
        for assignment in target.memberships.all():
            assignment.version += 1
            assignment.save()
        for prop in props:
            log(request.user, prop, "team.profile_updated", target.pk)
        member = Membership.objects.select_related("user", "property").get(pk=pk)
        return Response(TeamOutput(member).data)


class PasswordInput(serializers.Serializer):
    current_password = serializers.CharField(trim_whitespace=False, max_length=1024)
    new_password = serializers.CharField(trim_whitespace=False, max_length=1024)


class PasswordView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(request=PasswordInput, responses={204: None})
    @transaction.atomic
    def post(self, request):
        data = PasswordInput(data=request.data)
        data.is_valid(raise_exception=True)
        user = User.objects.select_for_update().get(pk=request.user.pk)
        if not user.check_password(data.validated_data["current_password"]):
            raise ValidationError("Current password is incorrect.")
        new = data.validated_data["new_password"]
        if user.check_password(new):
            raise ValidationError("Choose a different password.")
        try:
            validate_password(new, user)
        except DjangoValidationError as exc:
            raise ValidationError(exc.messages) from exc
        user.set_password(new)
        user.must_change_password = False
        user.temporary_expires_at = None
        user.temporary_used_at = None
        user.save()
        LoginSession.objects.filter(user=user).update(revoked=True)
        log(user, None, "auth.password_changed", user.pk)
        response = Response(status=204)
        for name in ["hotelops_access", "hotelops_refresh"]:
            response.delete_cookie(name, path="/api/v1/", samesite="Strict")
        return response


class AuditOutput(serializers.ModelSerializer):
    actor_name = serializers.CharField(source="actor.username", default="System")

    class Meta:
        model = AuditEvent
        fields = ["id", "actor_name", "action", "target", "created_at"]


class AuditView(ListAPIView):
    serializer_class = AuditOutput

    def get_queryset(self):
        membership_for(self.request.user, self.kwargs["property_id"], "manage_team")
        return AuditEvent.objects.filter(property_id=self.kwargs["property_id"]).select_related("actor").order_by("-id")
