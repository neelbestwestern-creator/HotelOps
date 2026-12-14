from datetime import timedelta
import pytest
from django.core.exceptions import ValidationError as ModelValidationError
from django.utils import timezone
from rest_framework.test import APIClient
from core.models import AuditEvent, Company, Membership, Property, User
from core.team import issue_temporary
from test_identity import login

pytestmark = pytest.mark.django_db


@pytest.fixture
def team():
    company = Company.objects.create(name="Synthetic")
    one = Property.objects.create(company=company, code="ONE", name="One")
    two = Property.objects.create(company=company, code="TWO", name="Two")
    gm = User.objects.create_user("sample", "gm@example.invalid", "example-pass-123")
    for prop in [one, two]:
        Membership.objects.create(user=gm, property=prop, role="gm")
    worker = User.objects.create_user("worker", "worker@example.invalid", "example-pass-123")
    member = Membership.objects.create(user=worker, property=one, role="employee")
    client = APIClient()
    login(client)
    return client, gm, one, two, member


def path(prop, suffix=""):
    return f"/api/v1/properties/{prop.pk}/team/{suffix}"


def create_data(*props):
    return {
        "username": "NEW.Worker",
        "email": "NEW@example.invalid",
        "first_name": "Synthetic",
        "role": "employee",
        "department": "housekeeping",
        "property_ids": [str(p.pk) for p in props],
    }


def test_existing_property_assignment_and_profile_versions(team):
    client, _, one, two, member = team
    values = {"username": "worker", "role": "employee", "department": "night_audit"}
    created = client.post(path(two, "assign-existing/"), values)
    assert created.status_code == 201
    assert User.objects.filter(username="worker").count() == 1
    assert client.post(path(two, "assign-existing/"), values).status_code == 409
    members = client.get(path(one)).data["results"]
    row = next(item for item in members if item["username"] == "worker")
    assert len(row["assignments"]) == 2
    profile = {
        "version": row["version"],
        "first_name": "Updated",
        "last_name": "Worker",
        "email": "updated@example.invalid",
        "language": "es",
    }
    assert client.put(path(one, f"{member.pk}/profile/"), profile).status_code == 200
    assert client.put(path(one, f"{member.pk}/profile/"), profile).status_code == 409
    target = User.objects.get(pk=member.user_id)
    assert target.language == "es"
    assert all(assignment.version == 2 for assignment in target.memberships.all())
    # Having a membership at another hotel is not authority to manage it.
    actor = User.objects.get(username="sample")
    assignment = actor.memberships.get(property=two)
    assignment.role = "employee"
    assignment.save()
    profile["version"] = 2
    assert client.put(path(one, f"{member.pk}/profile/"), profile).status_code == 403


def test_create_dual_property_identity_and_temporary_change(team):
    client, gm, one, two, _ = team
    result = client.post(path(one), create_data(one, two), format="json")
    assert result.status_code == 201
    temp = result.data["temporary_password"]
    user = User.objects.get(username="new.worker")
    assert user.email == "new@example.invalid"
    assert user.memberships.count() == 2
    assert not AuditEvent.objects.filter(target__contains=temp).exists()
    employee = APIClient()
    assert login(employee, "NEW.WORKER", temp).status_code == 204
    assert employee.get("/api/v1/me/").data["must_change_password"]
    assert employee.get(f"/api/v1/properties/{one.pk}/").status_code == 403
    second = APIClient()
    assert login(second, "new.worker", temp).status_code == 401
    assert (
        employee.post(
            "/api/v1/auth/password/", {"current_password": temp, "new_password": "A-new-complex-pass-5391"}
        ).status_code
        == 204
    )
    assert employee.get("/api/v1/me/").status_code == 401
    assert login(employee, "new.worker", "A-new-complex-pass-5391").status_code == 204
    assert employee.get(f"/api/v1/properties/{one.pk}/").status_code == 200


def test_duplicate_identity_and_forbidden_assignment(team):
    client, gm, one, two, _ = team
    data = create_data(one)
    assert client.post(path(one), data, format="json").status_code == 201
    assert client.post(path(one), data, format="json").status_code == 400
    member = gm.memberships.get(property=two)
    member.is_active = False
    member.save()
    assert client.post(path(one), create_data(one, two), format="json").status_code == 403


def test_list_filters_and_audit_are_scoped(team):
    client, _, one, two, member = team
    assert client.get(path(one) + "?search=worker&role=employee&department=front_desk&active=true").data["count"] == 1
    assert client.get(path(two) + "?search=worker").data["count"] == 0
    client.post(path(one, f"{member.pk}/action/"), {"action": "revoke_sessions"})
    assert client.get(f"/api/v1/properties/{one.pk}/audit/").data["count"] == 1
    assert client.get(f"/api/v1/properties/{two.pk}/audit/").data["count"] == 0


def test_update_role_concurrency_and_last_gm(team):
    client, gm, one, _, member = team
    values = {"version": 1, "role": "supervisor", "department": "housekeeping", "is_active": True}
    assert client.patch(path(one, f"{member.pk}/"), values).status_code == 200
    assert client.patch(path(one, f"{member.pk}/"), values).status_code == 409
    assert client.patch(path(one, f"{gm.memberships.get(property=one).pk}/"), values).status_code == 400
    assert member.user.has_perm("core.review_operations", one)


def test_cross_property_membership_ids_denied(team):
    client, _, one, two, member = team
    assert (
        client.patch(
            path(two, f"{member.pk}/"), {"version": 1, "role": "gm", "department": "accounting", "is_active": True}
        ).status_code
        == 404
    )
    assert client.post(path(two, f"{member.pk}/action/"), {"action": "deactivate"}).status_code == 404


@pytest.mark.parametrize("role", ["supervisor", "employee"])
def test_non_gm_cannot_manage(team, role):
    _, _, one, _, member = team
    member.role = role
    member.save()
    client = APIClient()
    login(client, "worker")
    assert client.get(path(one)).status_code == 403
    assert client.post(path(one), create_data(one), format="json").status_code == 403
    assert client.get(f"/api/v1/properties/{one.pk}/audit/").status_code == 403


def test_reset_revoke_disable_reactivate(team):
    client, _, one, _, member = team
    worker = APIClient()
    login(worker, "worker")
    route = path(one, f"{member.pk}/action/")
    assert client.post(route, {"action": "revoke_sessions"}).status_code == 200
    assert worker.get("/api/v1/me/").status_code == 401
    assert client.post(route, {"action": "deactivate"}).status_code == 200
    assert login(worker, "worker").status_code == 401
    assert client.post(route, {"action": "reactivate"}).status_code == 200
    result = client.post(route, {"action": "reset_password"})
    assert result.status_code == 200
    assert login(worker, "worker", result.data["temporary_password"]).status_code == 204


def test_global_actions_require_all_properties_and_protect_admin(team):
    client, gm, one, two, member = team
    Membership.objects.create(user=member.user, property=two, role="employee")
    own = gm.memberships.get(property=two)
    own.is_active = False
    own.save()
    route = path(one, f"{member.pk}/action/")
    assert client.post(route, {"action": "reset_password"}).status_code == 403
    own.is_active = True
    own.save()
    member.user.is_staff = True
    member.user.save()
    assert client.post(route, {"action": "reset_password"}).status_code == 403


def test_last_gm_identity_cannot_be_deactivated(team):
    client, gm, one, _, _ = team
    member = gm.memberships.get(property=one)
    assert client.post(path(one, f"{member.pk}/action/"), {"action": "deactivate"}).status_code == 400


def test_expired_temporary_credential_and_session(team):
    _, _, _, _, member = team
    user = member.user
    temp = issue_temporary(user)
    client = APIClient()
    assert login(client, "worker", temp).status_code == 204
    user.temporary_expires_at = timezone.now() - timedelta(seconds=1)
    user.save()
    assert client.get("/api/v1/me/").status_code == 401
    user.temporary_used_at = None
    user.save()
    assert login(APIClient(), "worker", temp).status_code == 401


def test_password_validation(team):
    client, *_ = team
    for old, new in [
        ("wrong", "Valid-new-pass-123"),
        ("example-pass-123", "example-pass-123"),
        ("example-pass-123", "a"),
    ]:
        assert client.post("/api/v1/auth/password/", {"current_password": old, "new_password": new}).status_code == 400


def test_bulk_membership_operations_rejected(team):
    _, _, _, _, member = team
    with pytest.raises(ModelValidationError):
        Membership.objects.filter(pk=member.pk).update(role="gm")
    with pytest.raises(ModelValidationError):
        Membership.objects.bulk_create([])
    with pytest.raises(ModelValidationError):
        Membership.objects.bulk_update([member], ["role"])
