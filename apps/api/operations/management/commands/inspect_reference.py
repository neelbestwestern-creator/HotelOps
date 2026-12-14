import json
from pathlib import Path
from django.core.management.base import BaseCommand
from operations.reference import inspect_reference


class Command(BaseCommand):
    help = "Inventory the supplied reference read-only without exposing identities or executing code."

    def add_arguments(self, parser):
        parser.add_argument("source")
        parser.add_argument("--output")

    def handle(self, *args, **options):
        result = inspect_reference(options["source"])
        text = json.dumps(result, indent=2)
        if options["output"]:
            path = Path(options["output"])
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding="utf-8")
        self.stdout.write(text)
