from rest_framework.permissions import BasePermission
from rest_framework.exceptions import PermissionDenied
from django.shortcuts import get_object_or_404
from .models import Membership


class OperationalAccess(BasePermission):
    message = "Change your temporary password before continuing."

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and not request.user.must_change_password)


def membership_for(user, property_id, permission="view_property"):
    membership = get_object_or_404(
        Membership.objects.select_related("property", "user"), user=user, property_id=property_id, is_active=True
    )
    if not user.has_perm(f"core.{permission}", membership.property):
        raise PermissionDenied("You do not have permission for this property.")
    return membership
