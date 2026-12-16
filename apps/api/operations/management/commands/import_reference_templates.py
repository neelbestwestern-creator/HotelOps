import json
from pathlib import Path
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import Max
from core.models import Property, User
from core.permissions import membership_for
from core.team import log
from operations.models import TemplateVersion
from operations.reference import reference_templates
from operations.checklists import TemplateInput


class Command(BaseCommand):
    help = "Preview or idempotently import reference checklist text as unpublished drafts. Does not activate staff or import rooms."

    def add_arguments(self, parser):
        parser.add_argument("source")
        parser.add_argument("--code", choices=["HIE", "SSP"], required=True)
        parser.add_argument("--translations")
        parser.add_argument("--property")
        parser.add_argument("--actor")
        parser.add_argument("--apply", action="store_true")

    def handle(self, *args, **options):
        translations = (
            json.loads(Path(options["translations"]).read_text(encoding="utf-8")) if options["translations"] else {}
        )
        rows = reference_templates(options["source"], options["code"], translations)
        if not options["apply"]:
            self.stdout.write(
                json.dumps(
                    {
                        "mode": "dry_run",
                        "templates": [
                            {
                                "key": row["key"],
                                "items": len(row["items"]),
                                "weekdays": row["weekdays"],
                                "effective_from": row["effective_from"].isoformat(),
                                "photos": sum(item["photo_required"] for item in row["items"]),
                            }
                            for row in rows
                        ],
                        "translation_status": "Owner-reviewed Spanish translations required before publication.",
                    }
                )
            )
            return
        if not options["actor"] or not options["property"]:
            raise CommandError("Applying drafts requires an existing authorized GM and explicit property UUID.")
        actor = User.objects.get(username=options["actor"])
        membership_for(actor, options["property"], "manage_team")
        with transaction.atomic():
            prop = Property.objects.select_for_update().get(pk=options["property"])
            if prop.code.upper() != options["code"]:
                raise CommandError("Reference property code does not match the destination.")
            created = 0
            for row in rows:
                existing = TemplateVersion.objects.filter(property=prop, key=row["key"])
                if any(all(getattr(template, key) == value for key, value in row.items()) for template in existing):
                    continue
                version = (existing.aggregate(latest=Max("version"))["latest"] or 0) + 1
                data = TemplateInput(data={**row, "version": version})
                data.is_valid(raise_exception=True)
                template = TemplateVersion.objects.create(property=prop, **data.validated_data)
                log(actor, prop, "reference.draft_imported", template.pk)
                created += 1
        self.stdout.write(f"Created {created} unpublished drafts. No users or rooms changed.")
