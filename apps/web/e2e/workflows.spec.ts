import { test, expect, type Page } from "@playwright/test";

test("Playbook publishes bilingual lessons, assigns staff and preserves learning history", async ({
  page,
  browser,
}) => {
  await login(page);
  const title = `Synthetic training ${Date.now()}`;
  await openWorkspace(page, "Playbook");
  await page
    .getByRole("button", { name: "Create course", exact: true })
    .click();
  let dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Course title (English)", { exact: false })
    .fill(title);
  await dialog
    .getByLabel("Course title (Spanish)", { exact: false })
    .fill(`Curso ${title}`);
  await dialog
    .getByLabel("Lesson title (English)", { exact: false })
    .fill("Escalation");
  await dialog
    .getByLabel("Lesson title (Spanish)", { exact: false })
    .fill("Escalamiento");
  await dialog
    .getByLabel("Lesson content (English)", { exact: false })
    .fill("Synthetic procedure: contact the supervisor.");
  await dialog
    .getByLabel("Lesson content (Spanish)", { exact: false })
    .fill("Procedimiento de prueba: contacte al supervisor.");
  await dialog
    .getByLabel(
      "I reviewed both languages and approve this course for property staff.",
      { exact: true },
    )
    .check();
  await dialog
    .getByRole("button", { name: "Publish course", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  const course = page
    .getByRole("heading", { name: title, exact: true })
    .locator("..");
  await course
    .getByRole("button", { name: "Assign training", exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: /Staff member/ }).click();
  await page.getByRole("option", { name: /^acceptance-worker / }).click();
  await dialog.getByLabel(/Due date/).fill("2020-01-01");
  await dialog.getByRole("button", { name: "Assign", exact: true }).click();
  await expect(dialog).toBeHidden();
  const context = await browser.newContext();
  const staff = await context.newPage();
  await login(staff, "acceptance-worker");
  await openWorkspace(staff, "My Work");
  await expect(staff.getByText(new RegExp(title))).toBeVisible();
  await openWorkspace(staff, "Playbook");
  await expect(
    staff.getByRole("button", { name: "Create course", exact: true }),
  ).toHaveCount(0);
  const learning = staff
    .getByRole("heading", { name: title, exact: true })
    .locator("..");
  await expect(learning.getByText("Overdue", { exact: true })).toBeVisible();
  await learning
    .getByRole("button", { name: "Continue learning", exact: true })
    .click();
  const reader = staff.getByRole("dialog");
  await expect(
    reader.getByText("Synthetic procedure: contact the supervisor.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    reader.getByRole("button", { name: "Record acknowledgment", exact: true }),
  ).toBeDisabled();
  await reader
    .getByLabel("I have read and understood this lesson.", { exact: true })
    .check();
  await reader
    .getByRole("button", { name: "Record acknowledgment", exact: true })
    .click();
  await expect(reader.getByRole("alert")).toContainText("Acknowledged");
  await reader.getByRole("button", { name: "Close", exact: true }).click();
  await expect(
    learning.getByText("100% complete", { exact: true }),
  ).toBeVisible();
  await course
    .getByRole("button", { name: "Archive course", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Archive course", exact: true })
    .click();
  await expect(course).toHaveCount(0);
  await staff.reload();
  await expect(
    learning.getByText("Archived course", { exact: true }),
  ).toBeVisible();
  await learning
    .getByRole("button", { name: "View learning record", exact: true })
    .click();
  await expect(
    reader.getByText("Synthetic procedure: contact the supervisor.", {
      exact: true,
    }),
  ).toBeVisible();
  await context.close();
});

test("grouped navigation restores pages with browser history and uses a compact frame", async ({
  page,
}) => {
  await login(page);
  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  await openWorkspace(page, "Document library");
  await expect(page).toHaveURL(/section=library/);
  await openWorkspace(page, "Calendar");
  await expect(page).toHaveURL(/section=calendar/);
  await page.goBack();
  await expect(page).toHaveURL(/section=library/);
  await expect(
    nav.getByRole("button", {
      name: "People & knowledge",
      exact: true,
      includeHidden: true,
    }),
  ).toHaveAttribute("aria-expanded", "true");
  await page.goForward();
  await expect(page).toHaveURL(/section=calendar/);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Calendar", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Back to home", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Overview", exact: true }),
  ).toBeVisible();
  if ((page.viewportSize()?.width ?? 0) >= 900) {
    const bounds = await nav.boundingBox();
    expect(bounds?.width).toBe(190);
    expect(await nav.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(
      true,
    );
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("native calendar saves events and gives employees read-only access", async ({
  page,
  browser,
}) => {
  await login(page);
  const title = `Synthetic staff meeting ${Date.now()}`;
  await openWorkspace(page, "Calendar");
  await page.getByLabel("Date", { exact: true }).fill("2027-02-01");
  await page
    .getByRole("button", { name: "New calendar event", exact: true })
    .click();
  const form = page.getByRole("dialog");
  await form.getByLabel(/^Title/).fill(title);
  await form.getByLabel(/^Location/).fill("Training room");
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(form).toBeHidden();
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await expect(form.getByLabel(/^Starts/)).toHaveValue("2027-02-01T09:00");
  await form.getByRole("button", { name: "Close", exact: true }).click();
  const context = await browser.newContext();
  const staff = await context.newPage();
  await login(staff, "acceptance-worker");
  await openWorkspace(staff, "Calendar");
  await staff.getByLabel("Date", { exact: true }).fill("2027-02-01");
  await staff.getByRole("button", { name: new RegExp(title) }).click();
  await expect(staff.getByRole("dialog").getByLabel(/^Title/)).toBeDisabled();
  await expect(
    staff
      .getByRole("dialog")
      .getByRole("button", { name: "Save", exact: true }),
  ).toHaveCount(0);
  await context.close();
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await form.getByLabel("Cancel this event", { exact: true }).check();
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(form).toBeHidden();
  await expect(
    page.getByRole("button", { name: new RegExp(`Cancelled.*${title}`) }),
  ).toBeVisible();
});

test("native library shares a scanned file and archives it with a reason", async ({
  page,
  browser,
}) => {
  await login(page);
  const title = `Synthetic handbook ${Date.now()}`;
  await openWorkspace(page, "Document library");
  await page.getByRole("button", { name: "New folder", exact: true }).click();
  let form = page.getByRole("dialog");
  await form.getByLabel(/^Folder name/).fill(`Training ${Date.now()}`);
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(form).toBeHidden();
  await page
    .getByRole("button", { name: "Upload document", exact: true })
    .click();
  form = page.getByRole("dialog");
  await form.getByLabel(/^Title/).fill(title);
  await form.locator('input[type="file"]').setInputFiles({
    name: "synthetic.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAE0lEQVR4nGP8//8/AwMDEwMYAAAkBgMBXaJOiAAAAABJRU5ErkJggg==",
      "base64",
    ),
  });
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(form).toBeHidden();
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  const context = await browser.newContext();
  const staff = await context.newPage();
  await login(staff, "acceptance-worker");
  await openWorkspace(staff, "Document library");
  await expect(
    staff.getByRole("button", { name: "Upload document", exact: true }),
  ).toHaveCount(0);
  const card = staff
    .getByRole("heading", { name: title, exact: true })
    .locator("..");
  const [file] = await Promise.all([
    staff.waitForEvent("download"),
    card.getByRole("button", { name: "Download", exact: true }).click(),
  ]);
  expect(await file.failure()).toBeNull();
  await context.close();
  await page
    .getByRole("heading", { name: title, exact: true })
    .locator("..")
    .getByRole("button", { name: "Archive document", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByLabel(/^Reason for archiving/)
    .fill("Synthetic test complete");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Archive document", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toHaveCount(0);
});

test("home workspace finder opens a working destination and resets by property", async ({
  page,
}) => {
  await login(page);
  await expect(
    page.getByRole("heading", {
      name: "Your property. Your day.",
      exact: true,
    }),
  ).toBeVisible();
  await page.getByLabel("Find a workspace", { exact: true }).fill("quality");
  await expect(
    page.getByRole("button", {
      name: "Open workspace: Quality walks",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Open workspace: My Work", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Open workspace: Quality walks", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Quality walks", exact: true }),
  ).toBeVisible();
  await openWorkspace(page, "Overview");
  await page.getByRole("button", { name: "Next week", exact: true }).click();
  await page.getByRole("button", { name: "This week", exact: true }).click();
  await page.getByRole("combobox", { name: "Property", exact: true }).click();
  await page.getByRole("option", { name: /TEST2/ }).click();
  await expect(
    page.getByLabel("Find a workspace", { exact: true }),
  ).toHaveValue("");
  await expect(
    page.getByText(/Due dates from your My Work preview/),
  ).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath("home.png"),
    fullPage: true,
  });
});

test("property discussion creates one follow-up and appears in My Work reviews", async ({
  page,
}) => {
  await login(page);
  const message = `Synthetic lobby update ${Date.now()}`;
  await openWorkspace(page, "Property discussions");
  await page.getByLabel(/^Message/).fill(message);
  await page.getByRole("button", { name: "Post update", exact: true }).click();
  const card = page.getByText(message, { exact: true }).locator("..");
  await card
    .getByRole("button", { name: "Create follow-up task", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Due/).fill("2027-02-01");
  await dialog
    .getByRole("button", { name: "Create follow-up task", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await expect(card.getByRole("button", { name: /Linked task/ })).toBeVisible();
  await card.getByRole("button", { name: /Replies/ }).click();
  await page.getByLabel(/^Message/).fill("Synthetic reply");
  await page.getByRole("button", { name: "Reply", exact: true }).click();
  await expect(
    page.getByText("Synthetic reply", { exact: true }),
  ).toBeVisible();
  await openWorkspace(page, "My Work");
  await expect(
    page.getByRole("heading", { name: "My Work", exact: true }),
  ).toBeVisible();
  await expect(page.getByText(new RegExp(message))).toBeVisible();
});

test("employee requests time off and GM approves with recorded reason", async ({
  page,
  browser,
}) => {
  await login(page, "acceptance-worker");
  await openWorkspace(page, "Time off");
  await page
    .getByRole("button", { name: "Request time off", exact: true })
    .click();
  const reason = `Synthetic leave ${Date.now()}`;
  const dialog = page.getByRole("dialog");
  const day = new Date(
    Date.UTC(2029, 0, 1) + Math.floor(Math.random() * 3000) * 86400000,
  )
    .toISOString()
    .slice(0, 10);
  await dialog.getByLabel(/^Start date/).fill(day);
  await dialog.getByLabel(/^End date/).fill(day);
  await dialog.getByLabel(/^Hours/).fill("2");
  await dialog.getByLabel(/^Brief reason/).fill(reason);
  await dialog
    .getByRole("button", { name: "Submit request", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(reason, { exact: true })).toBeVisible();
  const admin = await browser.newContext();
  const gm = await admin.newPage();
  await login(gm);
  await openWorkspace(gm, "Time off");
  const card = gm.getByText(reason, { exact: true }).locator("..");
  await card.getByRole("button", { name: "Approve", exact: true }).click();
  await gm
    .getByRole("dialog")
    .getByLabel(/^Decision/)
    .fill("Synthetic coverage checked");
  await gm.getByRole("button", { name: "Save decision", exact: true }).click();
  await expect(gm.getByRole("dialog")).toBeHidden();
  await expect(card.getByText("Approved", { exact: true })).toBeVisible();
  await expect(card.getByText(/Synthetic coverage checked/)).toBeVisible();
  await card
    .getByRole("button", { name: "Cancel request", exact: true })
    .click();
  await gm
    .getByRole("dialog")
    .getByLabel(/^Decision/)
    .fill("Synthetic test complete");
  await gm.getByRole("button", { name: "Save decision", exact: true }).click();
  await expect(gm.getByRole("dialog")).toBeHidden();
  await admin.close();
});

test("quality walk failure records a score and corrective task", async ({
  page,
}) => {
  await login(page);
  const me = await (await page.request.get("/api/v1/me/")).json();
  const prop = me.properties[0].id;
  const title = `Synthetic quality walk ${Date.now()}`;
  const templateResponse = await write(page, `properties/${prop}/templates/`, {
    key: `walk-${Date.now()}`,
    version: 1,
    title_en: title,
    title_es: "Recorrido de prueba",
    department: "front_desk",
    shift: "AM",
    weekdays: [0, 1, 2, 3, 4, 5, 6],
    kind: "quality_walk",
    items: [
      {
        key: "lobby",
        label_en: "Lobby lighting",
        label_es: "Iluminación del vestíbulo",
        section_en: "Public areas",
        section_es: "Áreas públicas",
        photo_required: false,
        inventory_required: false,
      },
    ],
  });
  expect(templateResponse.status()).toBe(201);
  const template = await templateResponse.json();
  expect(
    (
      await write(
        page,
        `properties/${prop}/templates/${template.id}/publish/`,
        {},
      )
    ).status(),
  ).toBe(200);
  const assigned = await write(page, `properties/${prop}/checklists/`, {
    template_id: template.id,
    assignee_id: me.id,
    business_date: "2027-02-01",
  });
  expect(assigned.status()).toBe(201);
  const assignment = await assigned.json();
  await openWorkspace(page, "Quality walks");
  await page
    .getByRole("row")
    .filter({ hasText: title })
    .getByRole("button", { name: "Open", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Public areas", { exact: true })).toBeVisible();
  await dialog.getByRole("combobox", { name: "Status", exact: true }).click();
  await page.getByRole("option", { name: "Fail", exact: true }).click();
  await dialog.getByLabel(/Reason/).fill("Synthetic light failed");
  await dialog
    .getByRole("button", { name: "Save progress", exact: true })
    .click();
  await dialog
    .getByRole("button", { name: "Submit for review", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  const history = await (
    await page.request.get(
      `/api/v1/properties/${prop}/checklists/${assignment.id}/history/`,
    )
  ).json();
  expect(history.results[0].snapshot.quality_score.percent).toBe(0);
  await page
    .getByRole("row")
    .filter({ hasText: title })
    .getByRole("button", { name: "Open", exact: true })
    .click();
  await expect(
    page.getByRole("dialog").getByText(/Follow-up task #/),
  ).toBeVisible();
});

test("Sunday count creates a reviewed purchase and records receiving once", async ({
  page,
}) => {
  await login(page);
  const me = await (await page.request.get("/api/v1/me/")).json();
  const prop = me.properties[0].id;
  const counts = await (
    await page.request.get(`/api/v1/properties/${prop}/inventory/counts/`)
  ).json();
  let cursor = Date.UTC(2026, 10, 29);
  while (
    counts.results.some(
      (row: { business_date: string }) =>
        row.business_date === new Date(cursor).toISOString().slice(0, 10),
    )
  )
    cursor -= 7 * 86400000;
  const day = new Date(cursor).toISOString().slice(0, 10);
  await openWorkspace(page, "Market inventory");
  await page
    .getByRole("button", { name: "Submit Sunday count", exact: true })
    .click();
  const form = page.getByRole("dialog");
  await form.getByLabel(/^Business date/).fill(day);
  await form.getByLabel(/^TEST-WATER - Sellable shelf units/).fill("4");
  await form.getByLabel(/^TEST-WATER - Sellable storage units/).fill("3");
  await form.getByLabel(/^TEST-WATER - Expired units \(excluded\)/).fill("2");
  await form.getByLabel(/^TEST-WATER - Damaged units \(excluded\)/).fill("1");
  await form
    .getByRole("button", { name: "Submit for review", exact: true })
    .click();
  await expect(form).toBeHidden();
  await page
    .getByRole("heading", { name: new RegExp(`^${day}`) })
    .locator("..")
    .getByRole("button", { name: "Create purchase draft", exact: true })
    .click();
  const purchase = page.getByRole("dialog");
  await purchase.getByRole("button", { name: "Approve", exact: true }).click();
  await purchase
    .getByLabel("Order reference / reason", { exact: true })
    .fill("SYNTHETIC-NO-REAL-ORDER");
  await purchase
    .getByRole("button", { name: "Record manual order", exact: true })
    .click();
  await purchase.getByLabel("Units received", { exact: true }).fill("18");
  await purchase
    .getByRole("button", { name: "Record receiving", exact: true })
    .click();
  await expect(
    purchase.getByRole("heading", { name: new RegExp(`${day}.*Received`) }),
  ).toBeVisible();
});
import AxeBuilder from "@axe-core/playwright";

test("rate calendar displays sourced group and corporate observations", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await login(page);
  const me = await (await page.request.get("/api/v1/me/")).json();
  const prop = me.properties[0].id;
  const sources = await (
    await page.request.get(`/api/v1/properties/${prop}/integrations/`)
  ).json();
  let source = sources.results.find(
    (row: { provider: string; dataset: string }) =>
      row.provider === "manual" && row.dataset === "rates",
  );
  if (!source)
    source = await (
      await write(page, `properties/${prop}/integrations/`, {
        provider: "manual",
        dataset: "rates",
        manual_enabled: true,
      })
    ).json();
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const csv = `business_date,room_type,current_bar,comparable_rate,group_rate,corporate_rate,occupancy,pickup,pace,tax_basis,cancellation_basis\n${day},Synthetic King,100,110,90,95,50,1,0,excluded,24 hours\n`;
  const csrf = (await (await page.request.get("/api/v1/auth/csrf/")).json())
    .csrfToken;
  const preview = await page.request.post(
    `/api/v1/properties/${prop}/integrations/${source.id}/imports/`,
    {
      headers: { "X-CSRFToken": csrf },
      multipart: {
        file: {
          name: "synthetic-rates.csv",
          mimeType: "text/csv",
          buffer: Buffer.from(csv),
        },
        source_time: new Date().toISOString(),
        source_reference: "Synthetic authorized rate export",
      },
    },
  );
  expect([200, 201]).toContain(preview.status());
  const run = await preview.json();
  expect(
    (
      await write(
        page,
        `properties/${prop}/integrations/${source.id}/imports/${run.id}/confirm/`,
        {
          checksum: run.checksum,
          source_totals_verified: true,
          correction_reason: "Synthetic rate reconciliation",
        },
      )
    ).status(),
  ).toBe(200);
  await openWorkspace(page, "Revenue & scores");
  await expect(
    page.getByRole("heading", { name: "Observed rate calendar", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", {
      name: "Observed rate calendar: Synthetic King, USD",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByText("Group rate", { exact: true })).toBeVisible();
  await expect(page.getByText("Corporate rate", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});

test("GM freezes a chargeback evidence packet and records manual recovery", async ({
  page,
}) => {
  await login(page);
  const me = await (await page.request.get("/api/v1/me/")).json();
  const prop = me.properties[0].id;
  const reference = `SYNTHETIC-CB-${Date.now()}`;
  const result = await write(page, `properties/${prop}/chargebacks/`, {
    case_reference: reference,
    processor: "Synthetic processor",
    reason_code: "test-only",
    category: "other",
    amount: "100.00",
    currency: "USD",
    last_four: "1234",
    reservation_reference: "SYNTHETIC-NO-GUEST",
    deadline: "2026-12-20T20:00:00Z",
    assignee_id: me.id,
  });
  expect(result.status()).toBe(201);
  await openWorkspace(page, "Chargebacks");
  const card = page
    .getByRole("heading", { name: new RegExp(`^${reference}`) })
    .locator("..");
  const file = {
    name: "synthetic.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAE0lEQVR4nGP8//8/AwMDEwMYAAAkBgMBXaJOiAAAAABJRU5ErkJggg==",
      "base64",
    ),
  };
  await card.locator('input[type="file"]').setInputFiles(file);
  await expect(
    card.getByRole("button", { name: /^Documents 1/ }),
  ).toBeVisible();
  await card
    .getByRole("combobox", { name: /^Category/ })
    .first()
    .click();
  await page
    .getByRole("option", { name: "Communication", exact: true })
    .click();
  await card.locator('input[type="file"]').setInputFiles(file);
  await expect(
    card.getByRole("button", { name: /^Documents 2/ }),
  ).toBeVisible();
  await card
    .getByLabel("Factual response supported by evidence", { exact: true })
    .fill("Synthetic acceptance response; no actual dispute or guest.");
  await card
    .getByRole("button", { name: "Save response", exact: true })
    .click();
  await card.getByRole("button", { name: "Approve", exact: true }).click();
  const download = page.waitForEvent("download");
  await card
    .getByRole("button", { name: "Download approved packet", exact: true })
    .click();
  expect((await download).suggestedFilename()).toMatch(/^chargeback-\d+\.pdf$/);
  await card
    .getByLabel("External ledger / portal reference", { exact: true })
    .fill("SYNTHETIC-PORTAL-NO-SUBMISSION");
  await card
    .getByRole("button", { name: "Record manual submission", exact: true })
    .click();
  await card.getByLabel("Amount recovered", { exact: true }).fill("100");
  await card
    .getByRole("button", { name: "Record outcome", exact: true })
    .click();
  await expect(
    card.getByText("Won · Amount recovered: USD 100.00", { exact: true }),
  ).toBeVisible();
});
const password =
  process.env.ACCEPTANCE_PASSWORD || "Synthetic-browser-test-123!";

async function openWorkspace(page: Page, name: string) {
  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  await expect(nav).toBeVisible();
  const mobileMenu = nav.getByRole("combobox", { name: "Sections" });
  if (await mobileMenu.isVisible()) {
    await mobileMenu.click();
    await page.getByRole("option", { name, exact: true }).click();
    return;
  }
  const item = nav.getByRole("button", {
    name,
    exact: true,
    includeHidden: true,
  });
  await expect(item).toBeAttached();
  const group = item.locator("xpath=ancestor::*[@data-nav-group]");
  if (await group.count()) {
    const toggle = group.locator("button[aria-expanded]");
    if ((await toggle.getAttribute("aria-expanded")) === "false")
      await toggle.click();
  }
  await item.click();
}

async function login(page: Page, username = "acceptance-gm") {
  await page.goto("/");
  await page.getByLabel("User ID", { exact: true }).fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Sign out", exact: true }),
  ).toBeVisible();
}
async function write(page: Page, path: string, body: unknown, method = "POST") {
  const csrf = await page.request.get("/api/v1/auth/csrf/");
  const token = (await csrf.json()).csrfToken;
  return page.request.fetch("/api/v1/" + path, {
    method,
    data: body,
    headers: { "X-CSRFToken": token },
  });
}
test("login, property switch, cross-tab session and logout", async ({
  page,
  context,
}) => {
  await login(page);
  await expect(
    page.getByRole("heading", { name: "Overview", exact: true }),
  ).toBeVisible();
  const me = await (await page.request.get("/api/v1/me/")).json();
  await page.getByRole("combobox", { name: "Property", exact: true }).click();
  await page.getByRole("option", { name: /TEST2/ }).click();
  await expect(page).toHaveURL(
    new RegExp(
      me.properties.find((p: { code: string }) => p.code === "TEST2").id,
    ),
  );
  const second = await context.newPage();
  await second.goto("/");
  await expect(
    second.getByRole("button", { name: "Sign out", exact: true }),
  ).toBeVisible();
  await page.bringToFront();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  expect((await second.request.get("/api/v1/me/")).status()).toBe(401);
});
test("English and Spanish sign-in accessibility and responsive layout", async ({
  page,
}) => {
  await page.goto("/");
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.getByRole("combobox", { name: "Language" }).click();
  await page.getByRole("option", { name: "Español" }).click();
  await expect(
    page.getByRole("button", { name: "Iniciar sesión", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
});
test("worker completes assigned checklist and cannot access another hotel", async ({
  page,
  browser,
}) => {
  const admin = await browser.newContext();
  const gm = await admin.newPage();
  await login(gm);
  const me = await (await gm.request.get("/api/v1/me/")).json();
  const one = me.properties.find((p: { code: string }) => p.code === "TEST1");
  const two = me.properties.find((p: { code: string }) => p.code === "TEST2");
  const team = await (
    await gm.request.get(
      `/api/v1/properties/${one.id}/team/?search=acceptance-worker`,
    )
  ).json();
  const templates = await (
    await gm.request.get(`/api/v1/properties/${one.id}/templates/`)
  ).json();
  const day = new Date(
    Date.UTC(2027, 0, 1) +
      test.info().project.name.length * 86400000 +
      test.info().repeatEachIndex * 86400000,
  )
    .toISOString()
    .slice(0, 10);
  const template = await (
    await write(gm, `properties/${one.id}/templates/`, {
      ...templates.results.find((r: { key: string }) => r.key === "acceptance"),
      key: `acceptance-${Date.now()}`,
      title_en: `Photo inspection ${Date.now()}`,
      items: [
        {
          key: "inspect",
          label_en: "Inspect the desk",
          label_es: "Inspecciona la recepción",
          photo_required: true,
          inventory_required: false,
        },
      ],
      version: 1,
    })
  ).json();
  expect(
    (
      await write(
        gm,
        `properties/${one.id}/templates/${template.id}/publish/`,
        {},
      )
    ).status(),
  ).toBe(200);
  const assignment = await write(gm, `properties/${one.id}/checklists/`, {
    template_id: template.id,
    assignee_id: team.results[0].user_id,
    business_date: day,
  });
  expect([200, 201]).toContain(assignment.status());
  const assigned = await assignment.json();
  await login(page, "acceptance-worker");
  expect([403, 404]).toContain(
    (await page.request.get(`/api/v1/properties/${two.id}/`)).status(),
  );
  await expect(
    page.getByRole("button", { name: "Add employee", exact: true }),
  ).toHaveCount(0);
  const row = page.getByRole("row").filter({ hasText: template.title_en });
  await row.getByRole("button", { name: "Open", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: "Status", exact: true }).click();
  await page.getByRole("option", { name: "Done", exact: true }).click();
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "synthetic.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAE0lEQVR4nGP8//8/AwMDEwMYAAAkBgMBXaJOiAAAAABJRU5ErkJggg==",
      "base64",
    ),
  });
  await expect(
    dialog.getByRole("button", { name: "Open 1", exact: true }),
  ).toBeVisible();
  await dialog
    .getByRole("button", { name: "Save progress", exact: true })
    .click();
  const attempts: unknown[] = [];
  await page.route(`**/checklists/${assigned.id}/submit/`, async (route) => {
    attempts.push(route.request().postDataJSON());
    if (attempts.length === 1) {
      expect((await route.fetch()).status()).toBe(200);
      await route.abort("failed");
    } else await route.continue();
  });
  await dialog
    .getByRole("button", { name: "Submit for review", exact: true })
    .click();
  await expect(
    dialog.getByText(/The submission response was interrupted/),
  ).toBeVisible();
  await expect(
    dialog.getByRole("combobox", { name: /^Status/ }),
  ).toBeDisabled();
  await dialog
    .getByRole("button", { name: "Retry submission", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await expect(row.getByText("Submitted", { exact: true })).toBeVisible();
  expect(attempts).toHaveLength(2);
  expect(attempts[1]).toEqual(attempts[0]);
  expect(
    (
      await (
        await page.request.get(
          `/api/v1/properties/${one.id}/checklists/${assigned.id}/history/`,
        )
      ).json()
    ).count,
  ).toBe(1);
  await admin.close();
});

test("temporary password change and session revocation", async ({
  page,
  browser,
}) => {
  await login(page);
  const me = await (await page.request.get("/api/v1/me/")).json();
  const property = me.properties[0].id;
  const username = `test-${Date.now()}`;
  const created = await write(page, `properties/${property}/team/`, {
    username,
    email: `${username}@example.invalid`,
    first_name: "Synthetic",
    role: "employee",
    department: "front_desk",
    property_ids: [property],
  });
  expect(created.status()).toBe(201);
  const temporary = (await created.json()).temporary_password;
  const context = await browser.newContext();
  const worker = await context.newPage();
  await worker.goto("/");
  await worker.getByLabel("User ID", { exact: true }).fill(username);
  await worker.getByLabel("Password", { exact: true }).fill(temporary);
  await worker.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    worker.getByRole("heading", { name: "Change password", exact: true }),
  ).toBeVisible();
  const next = "New-synthetic-browser-2468!";
  await worker.getByLabel(/^Current password/).fill(temporary);
  await worker.getByLabel(/^New password/).fill(next);
  await worker.getByLabel(/^Confirm new password/).fill(next);
  await worker.getByRole("button", { name: "Save", exact: true }).click();
  await worker.getByLabel("User ID", { exact: true }).fill(username);
  await worker.getByLabel("Password", { exact: true }).fill(next);
  await worker.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    worker.getByRole("button", { name: "Sign out", exact: true }),
  ).toBeVisible();
  const target = await (
    await page.request.get(
      `/api/v1/properties/${property}/team/?search=${username}`,
    )
  ).json();
  expect(
    (
      await write(
        page,
        `properties/${property}/team/${target.results[0].id}/action/`,
        { action: "revoke_sessions" },
      )
    ).status(),
  ).toBe(200);
  expect((await worker.request.get("/api/v1/me/")).status()).toBe(401);
  await context.close();
});

test("GM screens load without browser errors and dashboard is accessible", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await login(page);
  await expect(
    page.getByRole("heading", { name: "Overview", exact: true }),
  ).toBeVisible();
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  for (const name of [
    "Expenses & payment exceptions",
    "Chargebacks",
    "Events",
    "Revenue & scores",
    "Ownership reports",
    "Linen & cart inventory",
    "Integrations & imports",
    "Background jobs",
    "Reminders",
    "Property policies & fees",
  ]) {
    await openWorkspace(page, name);
    await expect(
      page.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("GM records a sourced property policy and workers have read-only access", async ({
  page,
  browser,
}) => {
  await login(page);
  await openWorkspace(page, "Property policies & fees");
  const code = `SYNTHETIC_${Date.now()}`;
  await page.getByLabel(/^Policy code/).fill(code);
  await page.getByLabel(/^Policy title/).fill("Synthetic text policy");
  await page.getByLabel(/^Effective from/).fill("2026-01-01");
  await page
    .getByLabel(/^Applicability and exemptions/)
    .fill("Test only. No actual fee.");
  await page
    .getByLabel(/^Verified source URL/)
    .fill("https://example.org/synthetic");
  await page.getByLabel(/^Verified at/).fill("2026-01-01T12:00");
  await page
    .getByLabel(/^Reason for recording or correcting/)
    .fill("Synthetic browser acceptance");
  await page
    .getByRole("button", { name: "Record verified policy", exact: true })
    .click();
  await expect(
    page
      .getByRole("heading", {
        name: `${code} · Synthetic text policy`,
        exact: true,
      })
      .first(),
  ).toBeVisible();
  const context = await browser.newContext();
  const worker = await context.newPage();
  await login(worker, "acceptance-worker");
  await openWorkspace(worker, "Property policies & fees");
  await expect(
    worker
      .getByRole("heading", {
        name: `${code} · Synthetic text policy`,
        exact: true,
      })
      .first(),
  ).toBeVisible();
  await expect(
    worker.getByRole("button", { name: "Record verified policy", exact: true }),
  ).toHaveCount(0);
  await context.close();
});

test("GM creates and downloads an ownership snapshot", async ({ page }) => {
  await login(page);
  await openWorkspace(page, "Ownership reports");
  await page.getByRole("combobox", { name: /^Period/ }).click();
  await page.getByRole("option", { name: "Monthly", exact: true }).click();
  await page.getByLabel(/^Start date/).fill("2026-11-01");
  await page.getByLabel(/^End date/).fill("2026-11-30");
  const summary = `Synthetic ownership review ${Date.now()}`;
  await page.getByLabel("Executive summary", { exact: true }).fill(summary);
  await page
    .getByRole("button", { name: "Create snapshot", exact: true })
    .click();
  await expect(page.getByText(summary, { exact: true })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "PDF", exact: true }).first().click();
  expect((await download).suggestedFilename()).toMatch(/^ownership-\d+\.pdf$/);
  const spreadsheet = page.waitForEvent("download");
  await page.getByRole("button", { name: "XLSX", exact: true }).first().click();
  expect((await spreadsheet).suggestedFilename()).toMatch(
    /^ownership-\d+\.xlsx$/,
  );
});

test("GM reconciles and confirms an authorized CSV import", async ({
  page,
}) => {
  await login(page);
  const me = await (await page.request.get("/api/v1/me/")).json();
  const prop = me.properties[0].id;
  const sources = await (
    await page.request.get(`/api/v1/properties/${prop}/integrations/`)
  ).json();
  if (
    !sources.results.some(
      (row: { provider: string; dataset: string }) =>
        row.provider === "manual" && row.dataset === "performance",
    )
  ) {
    expect(
      (
        await write(page, `properties/${prop}/integrations/`, {
          provider: "manual",
          dataset: "performance",
          manual_enabled: true,
        })
      ).status(),
    ).toBe(201);
  }
  await openWorkspace(page, "Integrations & imports");
  await page
    .getByRole("button", { name: "manual · PMS daily totals", exact: true })
    .click();
  await page.getByLabel(/^Source observation time/).fill("2026-12-01T12:00");
  await page
    .getByLabel(/^Source export reference/)
    .fill(`Synthetic export ${Date.now()}`);
  const revenue = (1000 + (Date.now() % 100000)) / 100;
  await page.getByLabel(/^CSV file/).setInputFiles({
    name: "synthetic.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      `business_date,available_rooms,sold_rooms,room_revenue\n2026-11-01,20,10,${revenue.toFixed(2)}\n`,
    ),
  });
  await page
    .getByRole("button", { name: "Validate & preview CSV", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: /^#\d+ · preview$/ }),
  ).toBeVisible();
  const confirm = page.getByRole("button", {
    name: "Confirm import",
    exact: true,
  });
  await expect(confirm).toBeDisabled();
  await page
    .getByLabel("Reason for replacing existing values", { exact: true })
    .fill("Synthetic browser correction");
  await page
    .getByRole("checkbox", {
      name: "I reconciled these totals and rows with the original export",
      exact: true,
    })
    .check();
  await confirm.click();
  await expect(
    page.getByRole("heading", { name: /^#\d+ · committed$/ }),
  ).toBeVisible();
});

test("housekeeper completes safe service and GM verifies room readiness", async ({
  page,
  browser,
}) => {
  await login(page);
  const me = await (await page.request.get("/api/v1/me/")).json();
  const prop = me.properties[0].id;
  const team = await (
    await page.request.get(
      `/api/v1/properties/${prop}/team/?search=acceptance-housekeeper`,
    )
  ).json();
  const number = `T${Date.now().toString().slice(-8)}`;
  const created = await write(page, `properties/${prop}/rooms/`, {
    number,
    room_type: "Synthetic King",
    floor: "1",
  });
  expect(created.status()).toBe(201);
  const room = await created.json();
  const assigned = await write(page, `properties/${prop}/housekeeping/`, {
    room_id: room.id,
    assignee_id: team.results[0].user_id,
    business_date: "2026-12-15",
    kind: "checkout",
    idempotency_key: crypto.randomUUID(),
  });
  expect(assigned.status()).toBe(201);
  const context = await browser.newContext();
  const worker = await context.newPage();
  await login(worker, "acceptance-housekeeper");
  await openWorkspace(worker, "Housekeeping");
  await worker
    .getByRole("row")
    .filter({ hasText: number })
    .getByRole("button", { name: "Open", exact: true })
    .click();
  const dialog = worker.getByRole("dialog");
  await expect(
    dialog.getByRole("button", { name: "Start work", exact: true }),
  ).toBeDisabled();
  await dialog
    .getByRole("checkbox", { name: "Guest is not present", exact: true })
    .check();
  await dialog
    .getByRole("checkbox", {
      name: "I will not handle personal belongings",
      exact: true,
    })
    .check();
  await dialog.getByRole("button", { name: "Start work", exact: true }).click();
  await dialog.getByRole("button", { name: "Complete", exact: true }).click();
  await expect(
    dialog.getByRole("heading", {
      name: new RegExp(`${number}.*Awaiting inspection`),
    }),
  ).toBeVisible();
  await page.bringToFront();
  await openWorkspace(page, "Housekeeping");
  await page
    .getByRole("row")
    .filter({ hasText: number })
    .getByRole("button", { name: "Open", exact: true })
    .click();
  const review = page.getByRole("dialog");
  await review
    .getByLabel("Inspection findings", { exact: true })
    .fill("Synthetic inspection passed");
  await review
    .getByRole("button", { name: "Pass inspection", exact: true })
    .click();
  await expect(
    review.getByRole("heading", { name: new RegExp(`${number}.*Complete`) }),
  ).toBeVisible();
  const rooms = await (
    await page.request.get(`/api/v1/properties/${prop}/rooms/`)
  ).json();
  expect(
    rooms.results.find((r: { id: number }) => r.id === room.id).readiness,
  ).toBe("ready");
  await context.close();
});

test("GM views checklist completion and downloads both formats", async ({
  page,
}) => {
  await login(page);
  await openWorkspace(page, "My checklists");
  await page
    .getByRole("button", { name: "Checklist completion report", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^First shift date/).fill("2026-12-01");
  await dialog.getByLabel(/^Last shift date/).fill("2026-12-13");
  await dialog
    .getByRole("button", { name: "View report", exact: true })
    .click();
  await expect(
    dialog.getByRole("columnheader", { name: "Assigned", exact: true }),
  ).toBeVisible();
  for (const kind of ["pdf", "xlsx"]) {
    const downloaded = page.waitForEvent("download");
    await dialog
      .getByRole("button", { name: kind.toUpperCase(), exact: true })
      .click();
    expect((await downloaded).suggestedFilename()).toBe(
      `checklist-completion.${kind}`,
    );
  }
});
