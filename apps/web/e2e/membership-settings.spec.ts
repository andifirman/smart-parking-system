import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { authSession } from "../src/test/fixtures";
import type { MembershipConfiguration } from "../src/lib/api";

const initial: MembershipConfiguration = {
  fee_rupiah: 100000,
  validity_days: 45,
  benefit_type: "free",
  benefit_value: null,
  version: 1,
  updated_by: authSession.user.id,
  created_at: "2026-11-21T03:00:00Z",
  updated_at: "2026-11-21T03:00:00Z",
};

async function openMembership(page: Page) {
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({ json: authSession }),
  );
  await page.route("**/api/pricing?**", (route) =>
    route.fulfill({
      json: { items: [], default_rate: null, total: 0, offset: 0, limit: 25 },
    }),
  );
  await page.goto("/pricing");
  await page.getByRole("tab", { name: "Membership", exact: true }).click();
}

async function screenshot(page: Page, name: string) {
  const directory = resolve("../../.impeccable/review");
  mkdirSync(directory, { recursive: true });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: resolve(directory, name),
    fullPage: true,
    animations: "disabled",
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}

async function chooseBenefit(page: Page, name: string) {
  await page
    .getByRole("combobox", { name: "Parking benefit", exact: true })
    .click();
  await page.getByRole("option", { name, exact: true }).click();
}

test("saves one shared fee, dynamic period and all benefit types with retained history", async ({
  page,
}, info) => {
  let configuration: MembershipConfiguration | null = null;
  const snapshots: MembershipConfiguration[] = [];
  await page.route("**/api/pricing/membership", (route) => {
    if (route.request().method() === "PUT") {
      expect(route.request().headers()["x-csrf-token"]).toBe(
        authSession.csrf_token,
      );
      const body = route.request().postDataJSON();
      expect(body.expected_version).toBe(configuration?.version ?? 0);
      const { expected_version: version, ...terms } = body;
      configuration = { ...initial, ...terms, version: version + 1 };
      snapshots.unshift(configuration!);
      return route.fulfill({ json: configuration });
    }
    return route.fulfill({ json: { configuration } });
  });
  await page.route("**/api/pricing/membership/changes?**", (route) =>
    route.fulfill({
      json: {
        items: snapshots.map((item) => ({
          ...item,
          actor_id: authSession.user.id,
          actor_name: "Test Admin",
        })),
        total: snapshots.length,
        offset: 0,
        limit: 25,
      },
    }),
  );
  await openMembership(page);
  await expect(
    page.getByText("Membership not configured", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Membership fee (Rp)", { exact: true }).fill("100000");
  await page.getByLabel("Validity (days)", { exact: true }).fill("45");
  await page
    .getByRole("button", { name: "Save membership settings", exact: true })
    .focus();
  await page.keyboard.press("Enter");
  const summary = page.getByRole("region", {
    name: "Current membership settings",
    exact: true,
  });
  await expect(summary).toContainText("100.000");
  await expect(summary).toContainText("45 days");
  await expect(summary).toContainText("Free parking");
  await expect(
    page.getByText("Membership settings saved.", { exact: true }),
  ).toBeVisible();
  await chooseBenefit(page, "Fixed amount discount");
  await page.getByLabel("Discount amount (Rp)", { exact: true }).fill("5000");
  await page.getByLabel("Validity (days)", { exact: true }).fill("17");
  await page
    .getByRole("button", { name: "Save membership settings", exact: true })
    .click();
  await expect(summary).toContainText("5.000 off per visit");
  await chooseBenefit(page, "Percentage discount");
  await expect(page.getByLabel("Discount (%)", { exact: true })).toHaveValue(
    "",
  );
  await page.getByLabel("Discount (%)", { exact: true }).fill("10");
  await page
    .getByRole("button", { name: "Save membership settings", exact: true })
    .click();
  await expect(summary).toContainText("10% off per visit");
  await page
    .getByRole("button", { name: "View membership history", exact: true })
    .click();
  const history = page.getByRole("region", {
    name: "Membership settings history",
    exact: true,
  });
  await expect(history).toContainText("45 days · Free parking");
  await expect(history).toContainText("17 days · Rp 5.000 off per visit");
  await expect(history).toContainText("10% off per visit");
  await expect(history.getByText(/By Test Admin/)).toHaveCount(3);
  await screenshot(page, `membership-settings-${info.project.name}.png`);
  await page
    .getByRole("button", { name: "Hide membership history", exact: true })
    .click();
  await expect(history).toHaveCount(0);
  await chooseBenefit(page, "Free parking");
  await expect(page.getByLabel("Discount (%)", { exact: true })).toHaveCount(0);
  await page
    .getByRole("button", { name: "Save membership settings", exact: true })
    .click();
  await expect(summary).toContainText("Free parking");
  await page.getByRole("tab", { name: "Membership", exact: true }).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(
    page.getByRole("tab", { name: "Parking", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(
    page.getByRole("heading", { name: "Parking pricing", exact: true }),
  ).toBeVisible();
});

test("recovers from loading errors, validates fields and reloads conflicting settings", async ({
  page,
}) => {
  let unavailable = true;
  let configuration = { ...initial };
  let puts = 0;
  await page.route("**/api/pricing/membership", (route) => {
    if (unavailable)
      return route.fulfill({
        status: 503,
        json: { detail: "Service temporarily unavailable." },
      });
    if (route.request().method() === "PUT") {
      puts += 1;
      if (puts === 1)
        return route.fulfill({
          status: 422,
          json: {
            detail: [{ loc: ["body", "fee_rupiah"], msg: "Invalid fee" }],
          },
        });
      configuration = { ...initial, version: 2, fee_rupiah: 200000 };
      return route.fulfill({
        status: 409,
        json: {
          detail:
            "Membership settings changed since you opened them. Reload settings and try again.",
        },
      });
    }
    return route.fulfill({ json: { configuration } });
  });
  await openMembership(page);
  await expect(
    page.getByText("Membership settings unavailable", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Save membership settings", exact: true }),
  ).toHaveCount(0);
  unavailable = false;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await page.getByLabel("Validity (days)", { exact: true }).fill("0");
  await page
    .getByRole("button", { name: "Save membership settings", exact: true })
    .click();
  expect(puts).toBe(0);
  await page.getByLabel("Validity (days)", { exact: true }).fill("60");
  await chooseBenefit(page, "Percentage discount");
  await page.getByLabel("Discount (%)", { exact: true }).fill("10.5");
  await page
    .getByRole("button", { name: "Save membership settings", exact: true })
    .click();
  expect(puts).toBe(0);
  await page.getByLabel("Discount (%)", { exact: true }).fill("101");
  await page
    .getByRole("button", { name: "Save membership settings", exact: true })
    .click();
  expect(puts).toBe(0);
  await page.getByLabel("Discount (%)", { exact: true }).fill("10");
  await page.getByLabel("Membership fee (Rp)", { exact: true }).fill("120000");
  await page
    .getByRole("button", { name: "Save membership settings", exact: true })
    .click();
  await expect(
    page.getByText("fee rupiah: Invalid fee", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByLabel("Membership fee (Rp)", { exact: true }),
  ).toHaveValue("120000");
  await page
    .getByRole("button", { name: "Save membership settings", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Reload settings", exact: true })
    .click();
  await expect(
    page.getByLabel("Membership fee (Rp)", { exact: true }),
  ).toHaveValue("200000");
  await expect(page.getByLabel("Validity (days)", { exact: true })).toHaveValue(
    "45",
  );
});

test("blocks duplicate saves and discards responses after session loss", async ({
  page,
}) => {
  let puts = 0;
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await page.route("**/api/pricing/membership", async (route) => {
    if (route.request().method() === "PUT") {
      puts += 1;
      await gate;
      return route.fulfill({
        json: { ...initial, fee_rupiah: 150000, version: 2 },
      });
    }
    return route.fulfill({ json: { configuration: initial } });
  });
  await page.route("**/api/pricing/membership/changes?**", (route) =>
    route.fulfill({ status: 401, json: { detail: "Sign in to continue." } }),
  );
  await openMembership(page);
  await page.getByLabel("Membership fee (Rp)", { exact: true }).fill("150000");
  await page
    .getByRole("button", { name: "Save membership settings", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Saving…", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByLabel("Validity (days)", { exact: true }),
  ).toBeDisabled();
  expect(puts).toBe(1);
  await page
    .getByRole("button", { name: "View membership history", exact: true })
    .click();
  await expect(page).toHaveURL(/\/login$/);
  finish();
  await expect(
    page.getByText("Membership settings saved.", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("region", {
      name: "Current membership settings",
      exact: true,
    }),
  ).toHaveCount(0);
});

test("retries history and paginates saved configuration versions", async ({
  page,
}) => {
  await page.route("**/api/pricing/membership", (route) =>
    route.fulfill({ json: { configuration: initial } }),
  );
  let fail = true;
  await page.route("**/api/pricing/membership/changes?**", (route) => {
    if (fail)
      return route.fulfill({
        status: 503,
        json: { detail: "History temporarily unavailable." },
      });
    const offset = Number(
      new URL(route.request().url()).searchParams.get("offset"),
    );
    const items = Array.from({ length: 26 }, (_, i) => ({
      ...initial,
      version: 26 - i,
      actor_id: authSession.user.id,
      actor_name: "Test Admin",
    }));
    return route.fulfill({
      json: {
        items: items.slice(offset, offset + 25),
        total: 26,
        offset,
        limit: 25,
      },
    });
  });
  await openMembership(page);
  await page
    .getByRole("button", { name: "View membership history", exact: true })
    .click();
  await expect(
    page.getByText("History unavailable", { exact: true }),
  ).toBeVisible();
  fail = false;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(page.getByText("Version 26", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Older settings", exact: true })
    .click();
  await expect(page.getByText("Version 1", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Older settings", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Newer settings", exact: true })
    .click();
  await expect(page.getByText("Version 26", { exact: true })).toBeVisible();
});
