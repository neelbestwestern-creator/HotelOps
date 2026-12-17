"""Read legacy literals as data. Never import or execute the supplied application."""

from datetime import date
import ast
import hashlib
import json
from pathlib import Path
from django.core.management.base import CommandError

PENDING = "[TRADUCCIÓN PENDIENTE] "


def literals(path):
    tree = ast.parse(Path(path).read_text(encoding="utf-8-sig"))
    values = {}
    for node in tree.body:
        if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
            if node.targets[0].id in {"TEMPLATES", "ADDITIONS", "SUNDAY_TASK"}:
                try:
                    values[node.targets[0].id] = ast.literal_eval(node.value)
                except (ValueError, TypeError) as exc:
                    raise CommandError(
                        "Checklist constants must be literal data; code execution is forbidden."
                    ) from exc
    if set(values) != {"TEMPLATES", "ADDITIONS", "SUNDAY_TASK"}:
        raise CommandError("The reference checklist format is unsupported.")
    return values


def reference_templates(path, code, translations=None):
    values = literals(path)
    translations = translations or {}
    templates = []
    for shift, weekdays, suffix in [
        ("AM", list(range(7)), ""),
        ("PM", list(range(7)), ""),
        ("NA", list(range(6)), ""),
        ("NA", [6], "-sunday"),
    ]:
        tasks = values["TEMPLATES"][shift] + values["ADDITIONS"][shift]
        if shift == "NA" and code.lower() == "ssp":
            tasks = [task.replace(" including garage", "") for task in tasks]
        if suffix:
            tasks.append(values["SUNDAY_TASK"])
        if not all(isinstance(task, str) and 0 < len(task) <= 500 for task in tasks):
            raise CommandError("Reference tasks must be nonempty strings under 500 characters.")
        items = []
        for index, task in enumerate(tasks):
            # Keep the legacy key; only new draft wording changes. Task 015 remains
            # the scheduled execution step, while task 006 verifies its results.
            if shift == "NA" and task == "Run night audit and verify reports":
                task = "Verify night audit results and review generated reports; do not run the audit again"
            photo = shift == "NA" and any(
                word in task.lower()
                for word in [
                    "security round",
                    "restock market",
                    "vacuum",
                    "restock front desk",
                    "clean front desk",
                ]
            )
            items.append(
                {
                    "key": f"task-{index + 1:03}",
                    "label_en": task,
                    "label_es": translations.get(task, PENDING + task),
                    "section_en": "",
                    "section_es": "",
                    "photo_required": photo,
                    "inventory_required": task == values["SUNDAY_TASK"],
                }
            )
        title = f"Reference {shift}{' Sunday' if suffix else ''} — GM review required"
        templates.append(
            {
                "key": f"reference-{shift.lower()}{suffix}",
                "title_en": title,
                "title_es": translations.get(title, PENDING + title),
                "department": "night_audit" if shift == "NA" else "front_desk",
                "shift": shift,
                "kind": "checklist",
                "effective_from": date(2026, 12, 13),
                "weekdays": weekdays,
                "items": items,
            }
        )
    return templates


def inspect_reference(root):
    root = Path(root).resolve()
    result = {
        "source": "Read-only reference configuration; not an approved roster or migration.",
        "properties": {},
        "unique_proposed_identities": 0,
        "databases": [],
        "checklist_source_sha256": hashlib.sha256((root / "frontdesk.py").read_bytes()).hexdigest(),
    }
    identities = set()
    for path in sorted((root / "configuration").glob("*.json")):
        config = json.loads(path.read_text(encoding="utf-8-sig"))
        rooms, employees = config.get("rooms", []), config.get("employees", [])
        for employee in employees:
            username = (
                employee.get("username", employee.get("name", "")) if isinstance(employee, dict) else str(employee)
            )
            if username:
                identities.add(username.strip().lower())
        result["properties"][path.stem] = {"proposed_rooms": len(rooms), "proposed_memberships": len(employees)}
    result["unique_proposed_identities"] = len(identities)
    for path in root.rglob("*"):
        if path.is_file() and path.suffix.lower() in [".db", ".sqlite", ".sqlite3"]:
            # Do not read arbitrary SQL or attach databases. A genuine SQLite file is opened read-only.
            import sqlite3

            if path.open("rb").read(16) != b"SQLite format 3\x00":
                raise CommandError("A database candidate is not SQLite.")
            with sqlite3.connect(path.as_uri() + "?mode=ro", uri=True) as connection:
                connection.execute("PRAGMA query_only=ON")
                tables = []
                for (name,) in connection.execute(
                    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
                ):
                    quoted = '"' + name.replace('"', '""') + '"'
                    count = connection.execute(f"SELECT count(*) FROM {quoted}").fetchone()[0]
                    tables.append({"table": name, "rows": count})
            result["databases"].append({"file": str(path.relative_to(root)), "tables": tables})
    result["history_status"] = (
        "Database inventory only; approved field and identity mapping required before historical migration."
        if result["databases"]
        else "No SQLite database supplied; there is no source history to migrate or reconcile."
    )
    return result
