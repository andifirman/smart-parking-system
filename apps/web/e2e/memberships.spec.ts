import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { authSession } from "../src/test/fixtures";
import type {
  Membership,
  MembershipConfiguration,
  MembershipLookup,
  MembershipPayment,
  MembershipStatusChanges,
} from "../src/lib/api";

const vehicle = {
  id: "b5c43df8-aad3-4dda-9c95-f0a55a39bd24",
  plate: "B1497LK",
  customer_name: "Ayu",
  version: 1,
  created_by: authSession.user.id,
  updated_by: authSession.user.id,
  created_at: "2026-11-21T03:00:00Z",
  updated_at: "2026-11-21T03:00:00Z",
};
const initialMember: Membership = {
  id: "5a59d7c5-94ef-468d-b0fe-e578792ad2e8",
  vehicle,
  start_date: "2026-11-21",
  expires_on: "2027-01-04",
  suspended: false,
  eligible: true,
  status: "active",
  version: 1,
  created_at: vehicle.created_at,
  updated_at: vehicle.updated_at,
};
const configuration: MembershipConfiguration = {
  fee_rupiah: 100000,
  validity_days: 45,
  benefit_type: "free",
  benefit_value: null,
  version: 1,
  updated_by: authSession.user.id,
  created_at: vehicle.created_at,
  updated_at: vehicle.updated_at,
};

async function mockMemberships(page: Page, role = "admin") {
  const state = {
    member: null as Membership | null,
    configuration: { ...configuration } as MembershipConfiguration | null,
    payments: [] as MembershipPayment[],
    changes: [] as MembershipStatusChanges["items"],
    calls: [] as Record<string, unknown>[],
    loseReply: false,
  };
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: { ...authSession, user: { ...authSession.user, role } },
    }),
  );
  await page.route("**/api/auth/logout", (route) =>
    route.fulfill({ json: { detail: "Signed out." } }),
  );
  await page.route("**/api/memberships**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (request.method() !== "GET")
      expect(request.headers()["x-csrf-token"]).toBe(authSession.csrf_token);
    if (request.method() === "POST") {
      const body = request.postDataJSON();
      state.calls.push(body);
      const previous = state.payments.find(
        (item) => item.request_id === body.request_id,
      );
      if (previous) return route.fulfill({ json: previous });
      const renewal = path.endsWith("/renew");
      expect(body.expected_configuration_version).toBe(1);
      expect(body.payment_confirmed).toBe(true);
      expect(body.quote_date).toBe("2026-11-21");
      if (renewal) {
        expect(body.expected_version).toBe(state.member!.version);
        expect(body.expected_vehicle_version).toBe(1);
      } else {
        expect(body.plate).toBe("B1497LK");
        expect(body.customer_name).toBe("Ayu");
        expect(body.expected_vehicle_version).toBeNull();
      }
      const periods = [
        ["2026-11-21", "2027-01-04"],
        ["2027-01-05", "2027-02-18"],
        ["2027-02-19", "2027-04-04"],
      ];
      const period = periods[Math.min(state.payments.length, 2)];
      const payment: MembershipPayment = {
        id: `payment-${state.payments.length + 1}`,
        request_id: body.request_id,
        membership_id: initialMember.id,
        action: renewal ? "renewal" : "enrollment",
        amount_rupiah: state.configuration!.fee_rupiah,
        method: state.configuration!.fee_rupiah
          ? "cash"
          : "no_payment_required",
        validity_days: 45,
        configuration_version: 1,
        benefit_type: "free",
        benefit_value: null,
        period_start: period[0],
        period_end: period[1],
        previous_expiry: state.member?.expires_on ?? null,
        plate: vehicle.plate,
        customer_name: "Ayu",
        actor_id: authSession.user.id,
        actor_name: authSession.user.display_name,
        paid_at: vehicle.created_at,
      };
      state.payments.unshift(payment);
      state.member = {
        ...(state.member ?? initialMember),
        expires_on: period[1],
        version: state.member ? state.member.version + 1 : 1,
      };
      if (state.loseReply) {
        state.loseReply = false;
        return route.abort("failed");
      }
      return route.fulfill({ json: payment });
    }
    if (request.method() === "PATCH") {
      const body = request.postDataJSON();
      expect(body.expected_version).toBe(state.member!.version);
      state.member = {
        ...state.member!,
        suspended: body.suspended,
        status: body.suspended ? "suspended" : "active",
        eligible: !body.suspended,
        version: state.member!.version + 1,
      };
      state.changes.unshift({
        id: `change-${state.changes.length}`,
        suspended: body.suspended,
        version: state.member.version,
        reason: body.reason,
        actor_id: authSession.user.id,
        actor_name: "Test Admin",
        created_at: vehicle.created_at,
      });
      return route.fulfill({ json: state.member });
    }
    const offset = Number(url.searchParams.get("offset"));
    if (path.endsWith("/payments")) {
      const from = url.searchParams.get("from_date");
      const through = url.searchParams.get("to_date");
      const payments = state.payments.filter((payment) => {
        const day = new Date(payment.paid_at).toLocaleDateString("en-CA", {
          timeZone: "Asia/Jakarta",
        });
        return (!from || day >= from) && (!through || day <= through);
      });
      return route.fulfill({
        json: {
          items: payments.slice(offset, offset + 25),
          total: payments.length,
          offset,
          limit: 25,
        },
      });
    }
    if (path.endsWith("/changes"))
      return route.fulfill({
        json: {
          items: state.changes.slice(offset, offset + 25),
          total: state.changes.length,
          offset,
          limit: 25,
        },
      });
    if (path === "/api/memberships") {
      const q = url.searchParams.get("q")?.toLowerCase() ?? "";
      const status = url.searchParams.get("status");
      const items =
        state.member &&
        (!q ||
          `${state.member.vehicle.plate} ${state.member.vehicle.customer_name}`
            .toLowerCase()
            .includes(q)) &&
        (status === "all" || status === state.member.status)
          ? [state.member]
          : [];
      return route.fulfill({
        json: { items, total: items.length, offset, limit: 25 },
      });
    }
    const nextPeriod =
      state.member?.expires_on === "2027-04-04"
        ? ["2027-04-05", "2027-05-19"]
        : state.member?.expires_on === "2027-02-18"
          ? ["2027-02-19", "2027-04-04"]
          : ["2027-01-05", "2027-02-18"];
    const details: MembershipLookup = {
      plate: "B1497LK",
      vehicle: state.member?.vehicle ?? null,
      membership: state.member,
      server_date: "2026-11-21",
      configuration: state.configuration,
      benefit: state.member?.eligible
        ? { benefit_type: "free", benefit_value: null }
        : null,
      quote: state.configuration
        ? {
            period_start: state.member ? nextPeriod[0] : "2026-11-21",
            period_end: state.member ? nextPeriod[1] : "2027-01-04",
            membership_start: "2026-11-21",
          }
        : null,
      unavailable_reason: state.configuration
        ? null
        : "Membership is not configured. Ask an admin to save settings in Pricing.",
    };
    return route.fulfill({ json: details });
  });
  return state;
}

async function findVehicle(page: Page) {
  await page.getByLabel("Vehicle plate", { exact: true }).fill("b 1497 lk");
  await page.getByRole("button", { name: "Find vehicle", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Membership details", exact: true }),
  ).toContainText("B1497LK");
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

test("enrolls, renews, suspends and resumes with immutable payment and status history", async ({
  page,
}, info) => {
  const state = await mockMemberships(page);
  await page.goto("/memberships");
  await expect(
    page.getByText("No memberships enrolled", { exact: true }),
  ).toBeVisible();
  await findVehicle(page);
  await page.getByLabel("Customer name", { exact: true }).fill("Ayu");
  await expect(
    page.getByRole("button", { name: "Record enrollment", exact: true }),
  ).toBeDisabled();
  await page.getByRole("checkbox").focus();
  await page.keyboard.press("Space");
  await page
    .getByRole("button", { name: "Record enrollment", exact: true })
    .click();
  await expect(
    page.getByText("Cash payment recorded", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Record renewal", exact: true }),
  ).toBeDisabled();
  await page.getByRole("checkbox").check();
  await page
    .getByRole("button", { name: "Record renewal", exact: true })
    .click();
  await expect.poll(() => state.payments.length).toBe(2);
  await expect(
    page.getByRole("region", { name: "Membership history", exact: true }),
  ).toContainText("Renewal");
  await page.getByLabel("Payments from", { exact: true }).fill("2026-11-22");
  await page
    .getByRole("button", { name: "Filter payments", exact: true })
    .click();
  await expect(
    page.getByText("No payments found for these dates."),
  ).toBeVisible();
  await page.getByLabel("Payments from", { exact: true }).fill("2026-11-21");
  await page.getByLabel("Payments through", { exact: true }).fill("2026-11-21");
  await page
    .getByRole("button", { name: "Filter payments", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: "Membership history", exact: true }),
  ).toContainText("Renewal");
  await page
    .getByLabel("Reason (optional)", { exact: true })
    .fill("Manual hold");
  await page
    .getByRole("button", { name: "Suspend membership", exact: true })
    .click();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(state.member!.suspended).toBe(false);
  await page
    .getByRole("button", { name: "Suspend membership", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm suspension", exact: true })
    .click();
  await expect(
    page.getByText("Membership suspended", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Membership details", exact: true }),
  ).toContainText("Regular parking price applies");
  await page.getByRole("checkbox").check();
  await page
    .getByRole("button", { name: "Record renewal", exact: true })
    .click();
  await expect.poll(() => state.payments.length).toBe(3);
  expect(state.member!.suspended).toBe(true);
  await expect(
    page.getByRole("button", { name: "Resume membership", exact: true }),
  ).toBeEnabled();
  await page
    .getByRole("button", { name: "Resume membership", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm resume", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Suspend membership", exact: true }),
  ).toBeVisible();
  await screenshot(page, `memberships-${info.project.name}.png`);
  await page.getByRole("tab", { name: "Status history", exact: true }).click();
  await expect(
    page.getByText("Reason: Manual hold", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Membership resumed", { exact: true }),
  ).toBeVisible();
});

test("recovers a committed payment after a lost response and browser reload", async ({
  page,
}) => {
  const state = await mockMemberships(page);
  state.loseReply = true;
  await page.goto("/memberships");
  await findVehicle(page);
  await page.getByLabel("Customer name", { exact: true }).fill("Ayu");
  await page.getByRole("checkbox").check();
  await page
    .getByRole("button", { name: "Record enrollment", exact: true })
    .click();
  await expect(
    page.getByText("Save not confirmed", { exact: true }),
  ).toBeVisible();
  expect(state.payments.length).toBe(1);
  const body = state.calls[0];
  await page.reload();
  await expect(
    page.getByText("Payment save needs confirmation", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Find vehicle", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Retry payment save", exact: true })
    .click();
  await expect(
    page.getByText("Cash payment recorded", { exact: true }),
  ).toBeVisible();
  expect(state.calls).toEqual([body, body]);
  expect(state.payments.length).toBe(1);
  expect(
    await page.evaluate(() =>
      sessionStorage.getItem("parking:membership-payment"),
    ),
  ).toBeNull();
});

test("operators enroll and recover validation or conflict errors without admin controls", async ({
  page,
}) => {
  const state = await mockMemberships(page, "operator");
  let reject = true;
  await page.route("**/api/memberships", (route) =>
    route.request().method() === "POST" && reject
      ? route.fulfill({
          status: 422,
          json: { detail: "Review the customer name." },
        })
      : route.fallback(),
  );
  await page.goto("/memberships");
  await findVehicle(page);
  await page.getByRole("checkbox").check();
  await page
    .getByRole("button", { name: "Record enrollment", exact: true })
    .click();
  expect(state.calls.length).toBe(0);
  await page.getByLabel("Customer name", { exact: true }).fill("Ayu");
  await page
    .getByRole("button", { name: "Record enrollment", exact: true })
    .click();
  await expect(
    page.getByText("Payment save rejected", { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Customer name", { exact: true })).toHaveValue(
    "Ayu",
  );
  reject = false;
  await page
    .getByRole("button", { name: "Record enrollment", exact: true })
    .click();
  await expect(
    page.getByText("Cash payment recorded", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Suspend membership", exact: true }),
  ).toHaveCount(0);
  await page.route("**/api/memberships/*/renew", (route) => {
    state.member = {
      ...state.member!,
      suspended: true,
      status: "suspended",
      eligible: false,
      version: 2,
    };
    return route.fulfill({
      status: 409,
      json: {
        detail:
          "This membership changed. Refresh details before recording another payment.",
      },
    });
  });
  await page.getByRole("checkbox").check();
  await page
    .getByRole("button", { name: "Record renewal", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Refresh membership details", exact: true })
    .click();
  await expect(
    page.getByText("Membership suspended", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("checkbox")).not.toBeChecked();
});

test("explains missing configuration and records zero fees without fictitious cash", async ({
  page,
}) => {
  const state = await mockMemberships(page);
  state.configuration = null;
  await page.goto("/memberships");
  await findVehicle(page);
  await expect(
    page.getByText("Payment unavailable", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Record enrollment", exact: true }),
  ).toHaveCount(0);
  state.configuration = { ...configuration, fee_rupiah: 0 };
  await page
    .getByRole("button", { name: "Refresh details", exact: true })
    .click();
  await page.getByLabel("Customer name", { exact: true }).fill("Ayu");
  await page
    .getByRole("checkbox", {
      name: "No payment is required; confirm this membership period.",
      exact: true,
    })
    .check();
  await page
    .getByRole("button", { name: "Record enrollment", exact: true })
    .click();
  await expect(
    page.getByText("Membership period recorded — no payment required", {
      exact: true,
    }),
  ).toBeVisible();
  expect(state.payments[0].method).toBe("no_payment_required");
  await page.getByLabel("Search memberships", { exact: true }).fill("Nobody");
  await page.getByLabel("Search memberships", { exact: true }).press("Enter");
  await expect(
    page.getByText("No matching memberships", { exact: true }),
  ).toBeVisible();
});

test("searches, filters and paginates membership records", async ({ page }) => {
  await mockMemberships(page);
  const items = Array.from({ length: 26 }, (_, i) => ({
    ...initialMember,
    id: `member-${i}`,
    status: i === 0 ? "expired" : "active",
    eligible: i !== 0,
    vehicle: {
      ...vehicle,
      id: `vehicle-${i}`,
      plate: `D${1000 + i}AA`,
      customer_name: i === 0 ? "W".repeat(100) : "Ayu",
    },
  }));
  await page.route("**/api/memberships?**", (route) => {
    const url = new URL(route.request().url());
    const offset = Number(url.searchParams.get("offset"));
    const q = url.searchParams.get("q") ?? "";
    const status = url.searchParams.get("status");
    const matches = items.filter(
      (item) =>
        (!q || item.vehicle.plate.includes(q)) &&
        (status === "all" || item.status === status),
    );
    return route.fulfill({
      json: {
        items: matches.slice(offset, offset + 25),
        total: matches.length,
        offset,
        limit: 25,
      },
    });
  });
  await page.goto("/memberships");
  await expect(page.getByRole("table")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(
    page.getByText("26–26 of 26 memberships", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Membership status filter", exact: true })
    .click();
  await page.getByRole("option", { name: "Expired", exact: true }).click();
  await expect(
    page.getByText("1–1 of 1 memberships", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Search memberships", { exact: true }).fill("D1000AA");
  await page.getByLabel("Search memberships", { exact: true }).press("Enter");
  await expect(page.getByRole("table")).toContainText("D1000AA");
});

test("sign-out clears an uncertain payment and prevents late receipt display", async ({
  page,
}) => {
  const state = await mockMemberships(page);
  state.loseReply = true;
  await page.goto("/memberships");
  await findVehicle(page);
  await page.getByLabel("Customer name", { exact: true }).fill("Ayu");
  await page.getByRole("checkbox").check();
  await page
    .getByRole("button", { name: "Record enrollment", exact: true })
    .click();
  await expect(
    page.getByText("Save not confirmed", { exact: true }),
  ).toBeVisible();
  const menu = page.getByRole("button", {
    name: "Open navigation menu",
    exact: true,
  });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(
    await page.evaluate(() =>
      sessionStorage.getItem("parking:membership-payment"),
    ),
  ).toBeNull();
  await expect(
    page.getByText("Cash payment recorded", { exact: true }),
  ).toHaveCount(0);
});
