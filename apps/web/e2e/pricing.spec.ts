import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { authSession, anprResult, sensorStatus } from "../src/test/fixtures";
import type { ParkingRate, ParkingRateInput } from "../src/lib/api";

const baseRate: ParkingRate = {
  id: "d827c947-cfc5-4bb0-988c-d9a381202bbf",
  name: "Regular",
  pricing_type: "duration",
  amount_rupiah: 5000,
  duration_value: 6,
  duration_unit: "hours",
  version: 1,
  is_default: false,
  updated_by: authSession.user.id,
  created_at: "2026-11-21T02:00:00Z",
  updated_at: "2026-11-21T02:00:00Z",
};

async function signedIn(page: Page, role = "admin") {
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: { ...authSession, user: { ...authSession.user, role } },
    }),
  );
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

async function durationType(page: Page) {
  await page
    .getByRole("combobox", { name: "Pricing type", exact: true })
    .click();
  await page
    .getByRole("option", { name: "Duration-based", exact: true })
    .click();
}

test("admins create flat and arbitrary-duration rates and choose one default", async ({
  page,
}, info) => {
  await signedIn(page);
  let items: ParkingRate[] = [];
  await page.route("**/api/pricing**", (route) => {
    const request = route.request();
    if (request.method() !== "GET")
      expect(request.headers()["x-csrf-token"]).toBe(authSession.csrf_token);
    if (request.method() === "POST") {
      const body = request.postDataJSON() as ParkingRateInput;
      if (body.name === "Flat")
        expect(body).toEqual({
          name: "Flat",
          pricing_type: "flat",
          amount_rupiah: 10000,
          duration_value: null,
          duration_unit: null,
        });
      if (body.name === "Short stay")
        expect(body).toEqual({
          name: "Short stay",
          pricing_type: "duration",
          amount_rupiah: 5000,
          duration_value: 17,
          duration_unit: "minutes",
        });
      const value = { ...baseRate, ...body, id: `rate-${items.length}` };
      items.push(value);
      return route.fulfill({ status: 201, json: value });
    }
    if (request.url().includes("/default")) {
      const body = request.postDataJSON();
      expect(body.expected_default_id).toBe(
        items.find((rate) => rate.is_default)?.id ?? null,
      );
      expect(body.expected_version).toBe(1);
      items = items.map((rate) => ({
        ...rate,
        is_default: rate.id === body.rate_id,
      }));
      return route.fulfill({ json: items.find((rate) => rate.is_default) });
    }
    return route.fulfill({
      json: {
        items,
        default_rate: items.find((rate) => rate.is_default) ?? null,
        total: items.length,
        offset: 0,
        limit: 25,
      },
    });
  });
  await page.goto("/pricing");
  await expect(
    page.getByText("No default rate selected", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("No rates configured", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Rate name", { exact: true }).fill("Flat");
  await page.getByLabel("Price (Rp)", { exact: true }).fill("10000");
  await page.getByRole("button", { name: "Create rate", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Flat saved.", { exact: true })).toBeVisible();
  await expect(page.getByRole("table")).toContainText("10.000 per visit");
  await expect(
    page.getByText("No default rate selected", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Make default", exact: true }).click();
  await expect(
    page.getByText("Flat is now the default rate.", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Rate name", { exact: true }).fill("Short stay");
  await durationType(page);
  await page.getByLabel("Price (Rp)", { exact: true }).fill("5000");
  await page.getByLabel("Every", { exact: true }).fill("17");
  await page
    .getByRole("combobox", { name: "Duration unit", exact: true })
    .focus();
  await page.keyboard.press("Space");
  await page.getByRole("option", { name: "Minutes", exact: true }).click();
  await page.getByRole("button", { name: "Create rate", exact: true }).click();
  await expect(
    page.getByText("Short stay saved.", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("row")
    .filter({ hasText: "Short stay" })
    .getByRole("button", { name: "Make default", exact: true })
    .click();
  await expect(
    page.getByText("Short stay is now the default rate.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Current default" }),
  ).toContainText("5.000 per 17 minutes");
  await expect(
    page.getByRole("table").getByText("Default", { exact: true }),
  ).toHaveCount(1);
  await screenshot(page, `pricing-${info.project.name}.png`);
});

test("edits a rate, retains its previous terms in history, and cancels editing", async ({
  page,
}, info) => {
  await signedIn(page);
  let rate = { ...baseRate, is_default: true };
  await page.route("**/api/pricing**", (route) => {
    if (route.request().url().includes("/changes"))
      return route.fulfill({
        json: {
          items: [
            {
              ...rate,
              id: "change-2",
              rate_id: rate.id,
              action: "updated",
              actor_id: authSession.user.id,
              actor_name: "Test Admin",
              previous_default_id: null,
            },
            {
              ...baseRate,
              id: "change-1",
              rate_id: rate.id,
              action: "created",
              actor_id: authSession.user.id,
              actor_name: "Test Admin",
              previous_default_id: null,
            },
          ],
          total: 2,
          offset: 0,
          limit: 25,
        },
      });
    if (route.request().method() === "PUT") {
      expect(route.request().postDataJSON()).toEqual({
        name: "Updated regular",
        pricing_type: "duration",
        amount_rupiah: 7500,
        duration_value: 9,
        duration_unit: "hours",
        expected_version: 1,
      });
      rate = {
        ...rate,
        name: "Updated regular",
        amount_rupiah: 7500,
        duration_value: 9,
        version: 2,
      };
      return route.fulfill({ json: rate });
    }
    return route.fulfill({
      json: {
        items: [rate],
        default_rate: rate,
        total: 1,
        offset: 0,
        limit: 25,
      },
    });
  });
  await page.goto("/pricing");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.getByLabel("Rate name", { exact: true })).toBeFocused();
  await page.getByLabel("Rate name", { exact: true }).fill("Discarded change");
  await page.getByRole("button", { name: "Cancel edit", exact: true }).click();
  await expect(page.getByLabel("Rate name", { exact: true })).toHaveValue("");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Rate name", { exact: true }).fill("Updated regular");
  await page.getByLabel("Price (Rp)", { exact: true }).fill("7500");
  await page.getByLabel("Every", { exact: true }).fill("9");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(
    page.getByText("Updated regular saved.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "History", exact: true }).click();
  const history = page.getByRole("region", {
    name: "History: Updated regular",
    exact: true,
  });
  await expect(history).toContainText("5.000 per 6 hours");
  await expect(history).toContainText("7.500 per 9 hours");
  await expect(history).toContainText("By Test Admin");
  await screenshot(page, `pricing-history-${info.project.name}.png`);
  await page
    .getByRole("button", { name: "Close history", exact: true })
    .click();
  await expect(history).toHaveCount(0);
});

test("shows request errors and stale edits without losing form values", async ({
  page,
}) => {
  await signedIn(page);
  let unavailable = true;
  let rate = { ...baseRate };
  let updates = 0;
  await page.route("**/api/pricing**", (route) => {
    if (unavailable)
      return route.fulfill({
        status: 503,
        json: { detail: "Service temporarily unavailable." },
      });
    if (route.request().method() === "PUT") {
      updates += 1;
      if (updates === 1)
        return route.fulfill({
          status: 422,
          json: {
            detail: [{ loc: ["body", "name"], msg: "Invalid rate name" }],
          },
        });
      rate = { ...rate, version: 2, amount_rupiah: 9000 };
      return route.fulfill({
        status: 409,
        json: {
          detail:
            "This rate changed since you opened it. Reload rates and try again.",
        },
      });
    }
    return route.fulfill({
      json: {
        items: [rate],
        default_rate: null,
        total: 1,
        offset: 0,
        limit: 25,
      },
    });
  });
  await page.goto("/pricing");
  await expect(
    page.getByText("Pricing unavailable", { exact: true }),
  ).toBeVisible();
  unavailable = false;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Rate name", { exact: true }).fill("Keep my input");
  await page.getByLabel("Every", { exact: true }).fill("0");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  expect(updates).toBe(0);
  await page.getByLabel("Every", { exact: true }).fill("6");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(
    page.getByText("name: Invalid rate name", { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Rate name", { exact: true })).toHaveValue(
    "Keep my input",
  );
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Reload rates", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Reload rates", exact: true }).click();
  await expect(page.getByRole("table")).toContainText("9.000 per 6 hours");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.getByLabel("Price (Rp)", { exact: true })).toHaveValue(
    "9000",
  );
});

test("paginates rates, blocks overlapping saves and clears pricing after session expiry", async ({
  page,
}) => {
  await signedIn(page);
  const items = Array.from({ length: 26 }, (_, i) => ({
    ...baseRate,
    id: `rate-${i}`,
    name: i === 0 ? "W".repeat(100) : `Rate ${i}`,
    is_default: i === 0,
  }));
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  let posts = 0;
  let expired = false;
  await page.route("**/api/pricing**", async (route) => {
    if (expired)
      return route.fulfill({
        status: 401,
        json: { detail: "Sign in to continue." },
      });
    if (route.request().method() === "POST") {
      posts += 1;
      await gate;
      return route.fulfill({
        status: 503,
        json: { detail: "Save failed. Please retry." },
      });
    }
    const offset = Number(
      new URL(route.request().url()).searchParams.get("offset"),
    );
    return route.fulfill({
      json: {
        items: items.slice(offset, offset + 25),
        default_rate: items[0],
        total: 26,
        offset,
        limit: 25,
      },
    });
  });
  await page.goto("/pricing");
  await expect(page.getByRole("table")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(
    page.getByText("26–26 of 26 rates", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Current default" }),
  ).toContainText("W".repeat(100));
  await page.getByLabel("Rate name", { exact: true }).fill("Pending");
  await page.getByLabel("Price (Rp)", { exact: true }).fill("1234");
  await page.getByRole("button", { name: "Create rate", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Saving…", exact: true }),
  ).toBeDisabled();
  await expect(page.getByLabel("Rate name", { exact: true })).toBeDisabled();
  expect(posts).toBe(1);
  finish();
  await expect(
    page.getByText("Save failed. Please retry.", { exact: true }),
  ).toBeVisible();
  expired = true;
  await page.getByRole("button", { name: "Previous", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("table")).toHaveCount(0);
});

test("operators cannot access pricing management or its navigation", async ({
  page,
}) => {
  await signedIn(page, "operator");
  await page.route("**/health", (route) =>
    route.fulfill({
      json: {
        status: "ok",
        models_loaded: true,
        devices: anprResult.devices,
        sensor: sensorStatus,
      },
    }),
  );
  await page.route("**/api/sensor/status", (route) =>
    route.fulfill({ json: sensorStatus }),
  );
  let requests = 0;
  await page.route("**/api/pricing**", (route) => {
    requests += 1;
    return route.fulfill({
      status: 403,
      json: { detail: "Admin access required." },
    });
  });
  await page.goto("/pricing");
  await expect(
    page.getByRole("button", { name: "Start camera" }),
  ).toBeVisible();
  await expect(page).toHaveURL("/");
  const menu = page.getByRole("button", { name: "Open navigation menu" });
  if (await menu.isVisible()) await menu.click();
  await expect(
    page.getByRole("link", { name: "Pricing", exact: true }),
  ).toHaveCount(0);
  expect(requests).toBe(0);
});
