from datetime import timedelta
import pytest
from django.utils import timezone
from rest_framework.test import APIClient
from core.models import Company, Property, Membership, User, LoginSession, AuditEvent

pytestmark = pytest.mark.django_db


@pytest.fixture
def setup():
    company = Company.objects.create(name="Synthetic Hotels")
    hie = Property.objects.create(company=company, code="HIE", name="Demo HIE")
    ssp = Property.objects.create(company=company, code="SSP", name="Demo SSP")
    outsider = Property.objects.create(company=Company.objects.create(name="Other"), code="OTHER", name="Other")
    user = User.objects.create_user(username="sample", email="sample@example.invalid", password="example-pass-123")
    Membership.objects.create(user=user, property=hie, role="supervisor")
    return user, hie, ssp, outsider


def login(client, username="sample", password="example-pass-123"):
    csrf = client.get("/api/v1/auth/csrf/").data["csrfToken"]
    response = client.post("/api/v1/auth/login/", {"username": username, "password": password}, HTTP_X_CSRFTOKEN=csrf)
    return response


def csrf(client):
    return client.get("/api/v1/auth/csrf/").data["csrfToken"]


def test_login_cookies_and_no_tokens_in_body(setup, settings):
    settings.DEBUG = False
    settings.SESSION_COOKIE_SECURE = True
    settings.SECURE_SSL_REDIRECT = False
    client = APIClient(enforce_csrf_checks=True)
    assert login(client).status_code == 204
    assert client.cookies["hotelops_access"]["httponly"]
    assert client.cookies["hotelops_access"]["secure"]
    assert client.cookies["hotelops_access"]["samesite"] == "Strict"
    result = client.get("/api/v1/me/")
    assert result.status_code == 200
    assert len(result.data["properties"]) == 1
    assert AuditEvent.objects.filter(action="auth.login").count() == 1


def test_login_requires_csrf(setup):
    client = APIClient(enforce_csrf_checks=True)
    assert client.post("/api/v1/auth/login/", {"username": "sample", "password": "example-pass-123"}).status_code == 403


def test_property_isolation_and_revocation(setup):
    user, hie, ssp, outsider = setup
    client = APIClient()
    login(client)
    assert client.get(f"/api/v1/properties/{hie.pk}/").status_code == 200
    for prop in [ssp, outsider]:
        assert client.get(f"/api/v1/properties/{prop.pk}/").status_code == 404
    membership = user.memberships.get(property=hie)
    membership.is_active = False
    membership.save()
    assert client.get(f"/api/v1/properties/{hie.pk}/").status_code == 404
    assert client.get("/api/v1/me/").data["properties"] == []


def test_dual_property_roles_do_not_leak(setup):
    user, hie, ssp, _ = setup
    Membership.objects.create(user=user, property=ssp, role="employee")
    client = APIClient()
    login(client)
    assert "review_operations" in client.get(f"/api/v1/properties/{hie.pk}/").data["permissions"]
    assert "review_operations" not in client.get(f"/api/v1/properties/{ssp.pk}/").data["permissions"]
    assert not user.has_perm("core.manage_team", hie)
    membership = user.memberships.get(property=hie)
    membership.role = "gm"
    membership.save()
    assert user.has_perm("core.manage_team", hie)
    membership.role = "employee"
    membership.save()
    assert not user.has_perm("core.manage_team", hie)


def test_membership_delete_removes_permission(setup):
    user, hie, _, _ = setup
    user.memberships.all().delete()
    assert not user.has_perm("core.view_property", hie)


def test_membership_cannot_be_moved_to_another_property(setup):
    from django.core.exceptions import ValidationError

    user, hie, ssp, _ = setup
    membership = user.memberships.get(property=hie)
    membership.property = ssp
    with pytest.raises(ValidationError):
        membership.save()
    membership.refresh_from_db()
    assert membership.property_id == hie.pk


def test_refresh_rotates_and_rejects_replay(setup):
    client = APIClient(enforce_csrf_checks=True)
    login(client)
    old = client.cookies["hotelops_refresh"].value
    assert client.post("/api/v1/auth/refresh/", HTTP_X_CSRFTOKEN=csrf(client)).status_code == 204
    assert client.cookies["hotelops_refresh"].value != old
    client.cookies["hotelops_refresh"] = old
    assert client.post("/api/v1/auth/refresh/", HTTP_X_CSRFTOKEN=csrf(client)).status_code == 401


def test_logout_revokes_copied_access_token(setup):
    client = APIClient(enforce_csrf_checks=True)
    login(client)
    stolen = client.cookies["hotelops_access"].value
    assert client.post("/api/v1/auth/logout/", HTTP_X_CSRFTOKEN=csrf(client)).status_code == 204
    client.cookies["hotelops_access"] = stolen
    assert client.get("/api/v1/me/").status_code == 401


@pytest.mark.parametrize("endpoint", ["refresh", "logout"])
def test_auth_writes_require_csrf(setup, endpoint):
    client = APIClient(enforce_csrf_checks=True)
    login(client)
    assert client.post(f"/api/v1/auth/{endpoint}/").status_code == 403


def test_disabled_user_loses_access_and_refresh(setup):
    user, *_ = setup
    client = APIClient()
    login(client)
    user.is_active = False
    user.save()
    assert client.get("/api/v1/me/").status_code == 401
    assert client.post("/api/v1/auth/refresh/").status_code == 401


def test_password_reset_invalidates_access(setup):
    user, *_ = setup
    client = APIClient()
    login(client)
    user.set_password("different-password-123")
    user.save()
    assert client.get("/api/v1/me/").status_code == 401
    assert client.post("/api/v1/auth/refresh/").status_code == 401


def test_absolute_session_expiry(setup):
    client = APIClient()
    login(client)
    LoginSession.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
    assert client.get("/api/v1/me/").status_code == 401
    assert client.post("/api/v1/auth/refresh/").status_code == 401


def test_bruteforce_lockout(setup):
    client = APIClient()
    for _ in range(5):
        assert login(client, password="wrong").status_code in [403, 401, 429]
    assert login(client).status_code != 204


def test_anonymous_and_empty_refresh_rejected():
    client = APIClient()
    assert client.get("/api/v1/me/").status_code == 401
    assert client.post("/api/v1/auth/refresh/").status_code == 401
