import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { authSession } from "../src/test/fixtures";
import type { Vehicle } from "../src/lib/api";

const vehicle: Vehicle = {
  id: "4dd832a8-6230-4ed3-ae84-7b769b06be39",
  plate: "B1497LK",
  customer_name: null,
  version: 1,
  created_by: authSession.user.id,
  updated_by: authSession.user.id,
  created_at: "2026-11-21T01:00:00Z",
  updated_at: "2026-11-21T01:00:00Z",
};

async function session(page: Page, role = "admin") {
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: { ...authSession, user: { ...authSession.user, role } },
    }),
  );
}

async function screenshot(page: Page, name: string) {
  const directory = resolve("../../.impeccable/review");
  mkdirSync(directory, { recursive: true });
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

test("registers a visitor with keyboard, searches, and paginates records", async ({
  page,
}, info) => {
  await session(page);
  let items: Vehicle[] = [];
  await page.route("**/api/vehicles**", async (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      expect(request.headers()["x-csrf-token"]).toBe(authSession.csrf_token);
      expect(request.postDataJSON()).toEqual({
        plate: "b 1497-lk",
        customer_name: null,
      });
      items = [
        vehicle,
        ...Array.from({ length: 25 }, (_, i) => ({
          ...vehicle,
          id: `vehicle-${i}`,
          plate: `D${i + 1000}AA`,
          customer_name: "Ayu",
        })),
      ];
      return route.fulfill({ status: 201, json: vehicle });
    }
    const url = new URL(request.url());
    const q = url.searchParams.get("q");
    const offset = Number(url.searchParams.get("offset"));
    const matches = q
      ? items.filter((item) => item.customer_name?.includes(q))
      : items;
    return route.fulfill({
      json: {
        items: matches.slice(offset, offset + 25),
        total: matches.length,
        offset,
        limit: 25,
      },
    });
  });
  await page.goto("/vehicles");
  await expect(
    page.getByText("No vehicles registered", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Plate", { exact: true }).fill("b 1497-lk");
  await page
    .getByRole("button", { name: "Register vehicle", exact: true })
    .focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByText("B1497LK registered.", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("table")).toContainText("B1497LK");
  await expect(page.getByLabel("Plate", { exact: true })).toHaveValue("");
  await screenshot(page, `vehicles-${info.project.name}.png`);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText("26–26 of 26 vehicles")).toBeVisible();
  await page.getByRole("button", { name: "Previous", exact: true }).click();
  await page.getByLabel("Search plate or customer").fill("Ayu");
  await page.getByLabel("Search plate or customer").press("Enter");
  await expect(page.getByText("1–25 of 25 vehicles")).toBeVisible();
  await expect(page.getByRole("table")).not.toContainText("B1497LK");
  await page.getByLabel("Search plate or customer").fill("Nobody");
  await page.getByLabel("Search plate or customer").press("Enter");
  await expect(
    page.getByText("No matching vehicles", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(page.getByRole("table")).toContainText("B1497LK");
});

test("admins correct plates with a reason and inspect the retained history", async ({
  page,
}, info) => {
  await session(page);
  let current = { ...vehicle };
  await page.route("**/api/vehicles**", (route) => {
    const request = route.request();
    if (request.url().includes("/changes"))
      return route.fulfill({
        json: {
          items: [
            {
              id: "change-1",
              vehicle_id: vehicle.id,
              actor_id: authSession.user.id,
              actor_name: "Test Admin",
              action: "updated",
              old_plate: vehicle.plate,
              new_plate: current.plate,
              old_customer_name: null,
              new_customer_name: "Ayu",
              reason: "Checked the physical plate",
              created_at: vehicle.created_at,
            },
          ],
          total: 1,
          offset: 0,
          limit: 25,
        },
      });
    if (request.method() === "PATCH") {
      expect(request.postDataJSON()).toEqual({
        plate: "B1498LK",
        customer_name: "Ayu",
        reason: "Checked the physical plate",
        expected_version: 1,
      });
      current = {
        ...current,
        plate: "B1498LK",
        customer_name: "Ayu",
        version: 2,
      };
      return route.fulfill({ json: current });
    }
    return route.fulfill({
      json: { items: [current], total: 1, offset: 0, limit: 25 },
    });
  });
  await page.goto("/vehicles");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Edit vehicle" });
  await dialog.getByLabel("Plate", { exact: true }).fill("B1498LK");
  await dialog.getByLabel("Customer name", { exact: true }).fill("Ayu");
  await expect(
    dialog.getByLabel("Correction reason (required)"),
  ).toHaveAttribute("required", "");
  await dialog
    .getByLabel("Correction reason (required)")
    .fill("Checked the physical plate");
  await screenshot(page, `vehicle-edit-${info.project.name}.png`);
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(
    page.getByText("B1498LK updated.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "History", exact: true }).click();
  const history = page.getByRole("dialog", { name: "Change history" });
  await expect(history.getByText("B1497LK → B1498LK")).toBeVisible();
  await expect(history.getByText("By Test Admin")).toBeVisible();
  await expect(
    history.getByText("Reason: Checked the physical plate"),
  ).toBeVisible();
  await screenshot(page, `vehicle-history-${info.project.name}.png`);
  await page.keyboard.press("Escape");
  await expect(history).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "History", exact: true }),
  ).toBeFocused();
});

test("operators edit names, handle stale versions, and cannot correct plates", async ({
  page,
}) => {
  await session(page, "operator");
  let current = { ...vehicle };
  let conflict = true;
  await page.route("**/api/vehicles**", (route) => {
    if (route.request().method() === "PATCH") {
      const body = route.request().postDataJSON();
      expect(body).not.toHaveProperty("plate");
      expect(body).not.toHaveProperty("reason");
      if (conflict) {
        conflict = false;
        current = { ...current, version: 2 };
        return route.fulfill({
          status: 409,
          json: {
            detail:
              "This vehicle changed since you opened it. Refresh and try again.",
          },
        });
      }
      expect(body.expected_version).toBe(2);
      current = { ...current, customer_name: body.customer_name, version: 3 };
      return route.fulfill({ json: current });
    }
    return route.fulfill({
      json: { items: [current], total: 1, offset: 0, limit: 25 },
    });
  });
  await page.goto("/vehicles");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Edit vehicle" });
  await expect(dialog.getByLabel("Plate", { exact: true })).toHaveAttribute(
    "readonly",
    "",
  );
  await expect(
    dialog.getByText("Only an admin can correct a registered plate."),
  ).toBeVisible();
  await expect(dialog.getByLabel("Correction reason")).toHaveCount(0);
  await dialog.getByLabel("Customer name", { exact: true }).fill("Ayu");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(
    dialog.getByText("Record not saved", { exact: true }),
  ).toBeVisible();
  await dialog
    .getByRole("button", { name: "Close and review latest records" })
    .click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await dialog.getByLabel("Customer name", { exact: true }).fill("Ayu");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("table")).toContainText("Ayu");
});

test("shows service and duplicate errors, blocks overlapping registration, and handles session loss", async ({
  page,
}) => {
  await session(page);
  let failed = true;
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  let posts = 0;
  await page.route("**/api/vehicles**", async (route) => {
    if (route.request().method() === "POST") {
      posts += 1;
      await gate;
      return route.fulfill({
        status: 409,
        json: {
          detail:
            "This plate is already registered. Search for its existing record.",
        },
      });
    }
    if (failed)
      return route.fulfill({
        status: 503,
        json: { detail: "Service temporarily unavailable." },
      });
    return route.fulfill({
      json: { items: [vehicle], total: 1, offset: 0, limit: 25 },
    });
  });
  await page.goto("/vehicles");
  await expect(
    page.getByText("Vehicles unavailable", { exact: true }),
  ).toBeVisible();
  failed = false;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(page.getByRole("table")).toContainText("B1497LK");
  await page.getByLabel("Plate", { exact: true }).fill("B1497LK");
  await page
    .getByRole("button", { name: "Register vehicle", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Registering…", exact: true }),
  ).toBeDisabled();
  expect(posts).toBe(1);
  finish();
  await expect(
    page.getByText("Vehicle not registered", { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Plate", { exact: true })).toHaveValue(
    "B1497LK",
  );
  await page.route("**/api/vehicles**", (route) =>
    route.fulfill({ status: 401, json: { detail: "Sign in to continue." } }),
  );
  await page.getByLabel("Search plate or customer").fill("Ayu");
  await page.getByLabel("Search plate or customer").press("Enter");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("table")).toHaveCount(0);
});
