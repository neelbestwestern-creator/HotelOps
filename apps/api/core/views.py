from datetime import timedelta
from django.conf import settings
from django.contrib.auth import authenticate
from django.db import transaction
from django.middleware.csrf import get_token, rotate_token
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from drf_spectacular.utils import extend_schema, inline_serializer
from guardian.shortcuts import get_perms
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import TokenError, InvalidToken
from .models import AuditEvent, LoginSession, Membership, User


class LoginInput(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    password = serializers.CharField(write_only=True, max_length=1024, trim_whitespace=False)


class PropertyOutput(serializers.Serializer):
    id = serializers.UUIDField(source="property_id")
    name = serializers.CharField(source="property.name")
    code = serializers.CharField(source="property.code")
    role = serializers.CharField()
    department = serializers.CharField()
    permissions = serializers.SerializerMethodField()

    def get_permissions(self, obj) -> list[str]:
        return sorted(get_perms(obj.user, obj.property))


class MeOutput(serializers.Serializer):
    id = serializers.IntegerField()
    username = serializers.CharField()
    email = serializers.EmailField()
    must_change_password = serializers.BooleanField()
    language = serializers.CharField()
    properties = PropertyOutput(many=True)


def set_tokens(response, access, refresh):
    for name, value, age in [("access", access, 300), ("refresh", refresh, 28800)]:
        response.set_cookie(
            f"hotelops_{name}",
            str(value),
            max_age=age,
            httponly=True,
            secure=settings.SESSION_COOKIE_SECURE,
            samesite="Strict",
            path="/api/v1/",
        )
    response["Cache-Control"] = "no-store"
    return response


@method_decorator(ensure_csrf_cookie, name="dispatch")
class CsrfView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    @extend_schema(responses=inline_serializer("CsrfOutput", {"csrfToken": serializers.CharField()}))
    def get(self, request):
        response = Response({"csrfToken": get_token(request)})
        response["Cache-Control"] = "no-store"
        return response


class PublicAuthView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get_authenticate_header(self, request):
        return 'Bearer realm="api"'


@method_decorator(csrf_protect, name="dispatch")
class LoginView(PublicAuthView):
    @extend_schema(request=LoginInput, responses={204: None})
    def post(self, request):
        data = LoginInput(data=request.data)
        data.is_valid(raise_exception=True)
        data.validated_data["username"] = data.validated_data["username"].strip().lower()
        user = authenticate(request=request._request, **data.validated_data)
        if user is None:
            raise AuthenticationFailed("Unable to sign in. Check your credentials or try later.")
        with transaction.atomic():
            user = User.objects.select_for_update().get(pk=user.pk)
            if user.must_change_password:
                if (
                    not user.temporary_expires_at
                    or user.temporary_expires_at <= timezone.now()
                    or user.temporary_used_at
                ):
                    raise AuthenticationFailed("Temporary credential expired or used. Contact your GM.")
                user.temporary_used_at = timezone.now()
                user.save()
            session = LoginSession.objects.create(user=user, expires_at=timezone.now() + timedelta(hours=8))
            refresh = RefreshToken.for_user(user)
            refresh["sid"] = str(session.pk)
            AuditEvent.objects.create(actor=user, action="auth.login")
        rotate_token(request)
        return set_tokens(Response(status=204), refresh.access_token, refresh)


@method_decorator(csrf_protect, name="dispatch")
class RefreshView(PublicAuthView):
    @extend_schema(request=None, responses={204: None})
    def post(self, request):
        try:
            raw = request.COOKIES.get("hotelops_refresh", "")
            token = RefreshToken(raw)
            JWTAuthentication().get_user(token)
            # Serialize refresh per family to reject concurrent reuse after rotation.
            with transaction.atomic():
                session = (
                    LoginSession.objects.select_for_update()
                    .filter(
                        pk=token.get("sid"),
                        user_id=token["user_id"],
                        user__is_active=True,
                        revoked=False,
                        expires_at__gt=timezone.now(),
                    )
                    .first()
                )
                if session is None:
                    raise InvalidToken("Sign in again.")
                serializer = TokenRefreshSerializer(data={"refresh": raw})
                serializer.is_valid(raise_exception=True)
                result = serializer.validated_data
            return set_tokens(Response(status=204), result["access"], result["refresh"])
        except TokenError as exc:
            raise InvalidToken("Sign in again.") from exc


@method_decorator(csrf_protect, name="dispatch")
class LogoutView(PublicAuthView):
    @extend_schema(request=None, responses={204: None})
    def post(self, request):
        try:
            token = RefreshToken(request.COOKIES.get("hotelops_refresh", ""))
            with transaction.atomic():
                LoginSession.objects.filter(pk=token.get("sid"), user_id=token["user_id"]).update(revoked=True)
                token.blacklist()
                AuditEvent.objects.create(actor_id=token["user_id"], action="auth.logout")
        except TokenError:
            pass
        response = Response(status=204)
        for name in ["hotelops_access", "hotelops_refresh"]:
            response.delete_cookie(name, path="/api/v1/", samesite="Strict")
        return response


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(responses=MeOutput)
    def get(self, request):
        memberships = request.user.memberships.filter(is_active=True).select_related("property", "user")
        response = Response(
            {
                "id": request.user.pk,
                "username": request.user.username,
                "email": request.user.email,
                "must_change_password": request.user.must_change_password,
                "language": request.user.language,
                "properties": PropertyOutput(memberships, many=True).data,
            }
        )
        response["Cache-Control"] = "no-store"
        return response


class PropertyView(APIView):
    @extend_schema(responses=PropertyOutput)
    def get(self, request, property_id):
        # Explicit URL context prevents one browser tab switching another tab's hotel.
        membership = get_object_or_404(
            Membership.objects.select_related("property", "user"),
            user=request.user,
            property_id=property_id,
            is_active=True,
        )
        if not request.user.has_perm("core.view_property", membership.property):
            from rest_framework.exceptions import PermissionDenied

            raise PermissionDenied()
        response = Response(PropertyOutput(membership).data)
        response["Cache-Control"] = "no-store"
        return response
