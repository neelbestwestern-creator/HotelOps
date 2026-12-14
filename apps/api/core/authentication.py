from django.utils import timezone
from rest_framework.authentication import SessionAuthentication
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.authentication import JWTAuthentication
from drf_spectacular.extensions import OpenApiAuthenticationExtension
from .models import LoginSession


class CookieJWTAuthentication(JWTAuthentication):
    def authenticate(self, request):
        raw = request.COOKIES.get("hotelops_access")
        if not raw:
            return None
        token = self.get_validated_token(raw)
        user = self.get_user(token)
        if user.must_change_password and (not user.temporary_expires_at or user.temporary_expires_at <= timezone.now()):
            raise AuthenticationFailed("Temporary credential expired. Contact your GM.")
        if not LoginSession.objects.filter(
            pk=token.get("sid"), user=user, revoked=False, expires_at__gt=timezone.now()
        ).exists():
            raise AuthenticationFailed("Sign in again.")
        SessionAuthentication().enforce_csrf(request)
        return user, token


class CookieJWTSchema(OpenApiAuthenticationExtension):
    target_class = "core.authentication.CookieJWTAuthentication"
    name = "cookieJWT"

    def get_security_definition(self, auto_schema):
        return {"type": "apiKey", "in": "cookie", "name": "hotelops_access"}
