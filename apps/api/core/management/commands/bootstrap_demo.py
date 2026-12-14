from getpass import getpass
from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from core.models import Company, Membership, Property, User


class Command(BaseCommand):
    help = "Create two synthetic properties and a demo GM. Never imports legacy staff."

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("Demo provisioning requires DJANGO_DEBUG=1.")
        username = input("Demo username: ").strip()
        email = input("Demo email: ").strip()
        if not username or not email:
            raise CommandError("Username and email are required.")
        if User.objects.filter(username=username).exists():
            raise CommandError("User exists; no password or permissions were changed.")
        password = getpass("Password (12+ characters): ")
        user = User(username=username, email=email)
        validate_password(password, user)
        user.full_clean(exclude=["password"])
        with transaction.atomic():
            user.set_password(password)
            user.save()
            company, _ = Company.objects.get_or_create(name="HotelOps synthetic demo")
            for code, name in [("HIE", "Holiday Inn Express — Demo"), ("SSP", "SureStay Plus — Demo")]:
                prop, _ = Property.objects.get_or_create(company=company, code=code, defaults={"name": name})
                Membership.objects.create(user=user, property=prop, role="gm")
        self.stdout.write(self.style.SUCCESS("Synthetic demo created. No real staff activated."))
