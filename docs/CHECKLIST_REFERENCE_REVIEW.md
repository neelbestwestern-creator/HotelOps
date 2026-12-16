# Checklist reference review

Reviewed December 16, 2026 against the supplied CHECKLISTS-0991.md release note.
The file describes a legacy release; it does not contain the individual checklist tasks.
The extracted reference remains the source for draft task text.

| Reference behavior | Current application |
| --- | --- |
| Expanded templates begin December 13, 2026 | Reference draft imports carry this effective date. The API rejects assignments with an earlier shift-start date. The template editor supports an optional first shift date. |
| Earlier records retain their task indices | Existing assignments stay linked to immutable template versions. This change does not rewrite assignments or existing templates. Legacy history still requires the actual source database. |
| Sunday inventory uses shift start, even after midnight | Explicit business date and Sunday weekday validation remain in place; overnight due dates are covered by tests. |
| Count quantities and suggested replenishment | Permanent SKUs, actual counts and target quantities are implemented, including pack rounding. |
| GM reviews Monday; no automatic purchase | Monday drafts and GM approval are implemented. Ordering is recorded manually. Scheduled creation requires the worker/scheduler services. |
| Restocking is separate | Receiving is a distinct action with quantity/discrepancy records. No automatic Tuesday receiving occurs. |
| Photos are reminders in the old release | Current required-photo enforcement remains enabled as specified by the PRD. This historical limitation is not a request to weaken verification. |
| New Spanish text was incomplete | Reference drafts accept Spanish translations; unresolved text blocks publication. Owner review remains required. |
| Old browser verification was pending | Current browser validation is documented separately in VALIDATION.md. |

Validation for the effective-date change: checklist/reference tests cover rejection before
December 13, acceptance on that date, preservation of earlier assignments, and repeatable
reference imports. Existing templates with no first shift date retain their previous behavior.
Reimporting a changed reference creates a new unpublished version; it does not edit published
versions or automatically activate staff/checklists.
