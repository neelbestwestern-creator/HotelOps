import os
from datetime import timedelta
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone
from core.models import Company, Property, User, Membership
from operations.models import Room, TemplateVersion, InventorySKU, Assignment


class Command(BaseCommand):
    help = "Seed isolated synthetic acceptance/load data. Refuses normal settings."

    def add_arguments(self, parser):
        parser.add_argument("--users", type=int, default=0)

    @transaction.atomic
    def handle(self, *args, **options):
        if not getattr(settings, "ACCEPTANCE_TEST_MODE", False):
            raise CommandError("This command requires isolated acceptance settings.")
        password = os.environ.get("ACCEPTANCE_PASSWORD")
        if not password or len(password) < 12:
            raise CommandError("Set a synthetic ACCEPTANCE_PASSWORD of at least 12 characters.")
        company, _ = Company.objects.get_or_create(name="Synthetic acceptance tests")
        props = []
        for code in ["TEST1", "TEST2"]:
            prop, _ = Property.objects.get_or_create(
                company=company, code=code, defaults={"name": f"Synthetic Hotel {code[-1]}"}
            )
            props.append(prop)
            for number in range(101, 111):
                Room.objects.get_or_create(
                    property=prop, number=str(number), defaults={"room_type": "King", "floor": "1"}
                )
            TemplateVersion.objects.get_or_create(
                property=prop,
                key="acceptance",
                version=1,
                defaults={
                    "title_en": "Synthetic daily inspection",
                    "title_es": "Inspección diaria de prueba",
                    "department": "front_desk",
                    "shift": "AM",
                    "weekdays": list(range(7)),
                    "published": True,
                    "items": [
                        {
                            "key": "inspect",
                            "label_en": "Inspect the desk",
                            "label_es": "Inspecciona la recepción",
                            "photo_required": False,
                            "inventory_required": False,
                        }
                    ],
                },
            )
            InventorySKU.objects.get_or_create(
                property=prop,
                code="TEST-WATER",
                defaults={
                    "name": "Synthetic water",
                    "vendor": "Synthetic vendor",
                    "target": 24,
                    "pack_size": 6,
                    "round_to_pack": True,
                    "unit_cost": "1.00",
                },
            )
        identities = [
            ("acceptance-gm", "gm", "front_desk", props),
            ("acceptance-worker", "employee", "front_desk", props[:1]),
            ("acceptance-housekeeper", "employee", "housekeeping", props[:1]),
        ]
        identities.extend(
            (f"load-{index:03}", "gm" if index < 5 else "employee", "front_desk", [props[index % 2]])
            for index in range(options["users"])
        )
        for username, role, department, hotels in identities:
            user, created = User.objects.get_or_create(
                username=username, defaults={"email": username + "@example.invalid"}
            )
            if not created and user.memberships.exclude(property__company=company).exists():
                raise CommandError("Synthetic identity collides with another company.")
            user.set_password(password)
            user.is_active = True
            user.must_change_password = False
            user.save()
            for prop in hotels:
                membership, created = Membership.objects.get_or_create(
                    user=user, property=prop, defaults={"role": role, "department": department}
                )
                if not created and (membership.role != role or not membership.is_active):
                    membership.role = role
                    membership.is_active = True
                    membership.save()
                if username.startswith("load-"):
                    template = TemplateVersion.objects.get(property=prop, key="acceptance", version=1)
                    Assignment.objects.get_or_create(
                        property=prop,
                        template_key="acceptance",
                        assignee=user,
                        business_date=timezone.localdate(),
                        shift="AM",
                        defaults={"template": template, "due_at": timezone.now() + timedelta(hours=8)},
                    )
        self.stdout.write(f"Seeded {len(identities)} synthetic identities and two test hotels.")
