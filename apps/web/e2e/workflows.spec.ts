import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
const password =
  process.env.ACCEPTANCE_PASSWORD || "Synthetic-browser-test-123!";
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
  await dialog
    .getByRole("button", { name: "Submit for review", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await expect(row.getByText("Submitted", { exact: true })).toBeVisible();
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
    await page.getByRole("button", { name, exact: true }).click();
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
  await page
    .getByRole("button", { name: "Property policies & fees", exact: true })
    .click();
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
  await worker
    .getByRole("button", { name: "Property policies & fees", exact: true })
    .click();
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
  await page
    .getByRole("button", { name: "Ownership reports", exact: true })
    .click();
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
