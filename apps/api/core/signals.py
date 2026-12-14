from django.contrib.auth.models import Group
from django.db.models.signals import post_save, post_delete
from django.dispatch import receiver
from guardian.shortcuts import assign_perm
from .models import Membership

ROLE_PERMISSIONS = {
    "employee": ["view_property"],
    "supervisor": ["view_property", "review_operations"],
    "gm": ["view_property", "review_operations", "manage_team", "view_portfolio"],
}


def sync_membership(instance, deleted=False):
    # Groups belong to a single property. Never grant global role permissions.
    prefix = f"property:{instance.property_id}:"
    instance.user.groups.remove(*Group.objects.filter(name__startswith=prefix))
    if deleted or not instance.is_active:
        return
    group, _ = Group.objects.get_or_create(name=f"{prefix}{instance.role}")
    for permission in ROLE_PERMISSIONS[instance.role]:
        assign_perm(permission, group, instance.property)
    instance.user.groups.add(group)


@receiver(post_save, sender=Membership)
def membership_saved(sender, instance, **kwargs):
    sync_membership(instance)


@receiver(post_delete, sender=Membership)
def membership_deleted(sender, instance, **kwargs):
    sync_membership(instance, deleted=True)
