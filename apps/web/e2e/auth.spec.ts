import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { anprResult, authSession, sensorStatus } from "../src/test/fixtures";

test.beforeEach(({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
});

const password = "correct horse battery staple";
const invitationToken = "x".repeat(43);
const operator = {
  ...authSession.user,
  id: "c348e92e-2d67-4ee3-ab3d-ddf410155e95",
  email: "operator@example.com",
  display_name: "Operator",
  role: "operator" as const,
};

async function mockInspection(page: Page) {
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
  await page.route("**/api/anpr", (route) =>
    route.fulfill({ json: anprResult }),
  );
}

async function signedIn(page: Page) {
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({ json: authSession }),
  );
  await mockInspection(page);
}

async function openNavigation(page: Page) {
  const menu = page.getByRole("button", { name: "Open navigation menu" });
  if (await menu.isVisible()) await menu.click();
}

async function fit(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
}

async function screenshot(page: Page, name: string) {
  const directory = resolve("../../.impeccable/review");
  mkdirSync(directory, { recursive: true });
  await page.screenshot({
    path: resolve(directory, name),
    fullPage: true,
    animations: "disabled",
  });
}

test("signs in with keyboard, shows errors, sends CSRF, and signs out", async ({
  page,
}, info) => {
  let authenticated = false;
  await mockInspection(page);
  await page.route("**/api/auth/session", (route) =>
    route.fulfill(
      authenticated
        ? { json: authSession }
        : { status: 401, json: { detail: "Sign in to continue." } },
    ),
  );
  await page.route("**/api/auth/login", async (route) => {
    if (route.request().postDataJSON().password !== password)
      return route.fulfill({
        status: 401,
        json: { detail: "Email or password is incorrect." },
      });
    authenticated = true;
    return route.fulfill({ json: authSession });
  });
  await page.route("**/api/auth/logout", async (route) => {
    expect(route.request().headers()["x-csrf-token"]).toBe(
      authSession.csrf_token,
    );
    authenticated = false;
    return route.fulfill({ json: { detail: "Signed out." } });
  });
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.getByLabel("Email", { exact: true }).fill("admin@example.com");
  await page.getByLabel("Password", { exact: true }).fill("wrong");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Email or password is incorrect.")).toBeVisible();
  await screenshot(page, `login-${info.project.name}.png`);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page
    .getByRole("button", { name: "Show password", exact: true })
    .click();
  await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute(
    "type",
    "text",
  );
  await page.getByLabel("Password", { exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: "Start camera" }),
  ).toBeVisible();
  await openNavigation(page);
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await fit(page);
});

test("accepts an invitation without exposing its token in URLs", async ({
  page,
}, info) => {
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({ json: authSession }),
  );
  const requestUrls: string[] = [];
  page.on("request", (request) => requestUrls.push(request.url()));
  await page.route("**/api/auth/invitation-preview", (route) => {
    expect(route.request().postDataJSON()).toEqual({ token: invitationToken });
    return route.fulfill({
      json: {
        email: operator.email,
        role: "operator",
        expires_at: authSession.expires_at,
      },
    });
  });
  await page.route("**/api/auth/accept-invitation", (route) => {
    expect(route.request().postDataJSON()).toEqual({
      token: invitationToken,
      display_name: "New Operator",
      password,
    });
    return route.fulfill({
      status: 201,
      json: { detail: "Account created. Sign in to continue." },
    });
  });
  await page.goto(`/invite#token=${invitationToken}`);
  await expect(page.getByText(operator.email, { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/invite$/);
  await page.getByLabel("Display name", { exact: true }).fill("New Operator");
  await page.getByLabel("New password", { exact: true }).fill(password);
  await screenshot(page, `invitation-${info.project.name}.png`);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(
    page.getByText("Account created. Sign in to continue."),
  ).toBeVisible();
  expect(requestUrls.every((url) => !url.includes(invitationToken))).toBe(true);
  await page.reload();
  await expect(
    page.getByText("Link unavailable", { exact: true }),
  ).toBeVisible();
  await fit(page);
});

test("handles expired links and completes password recovery", async ({
  page,
}) => {
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({ status: 401, json: { detail: "Sign in" } }),
  );
  await page.route("**/api/auth/reset-preview", (route) =>
    route.fulfill({
      status: 400,
      json: { detail: "This reset link is invalid or expired." },
    }),
  );
  await page.goto(`/reset-password#token=${invitationToken}`);
  await expect(
    page.getByText("This reset link is invalid or expired."),
  ).toBeVisible();
  await page.route("**/api/auth/reset-preview", (route) =>
    route.fulfill({
      json: { email: operator.email, expires_at: authSession.expires_at },
    }),
  );
  await page.route("**/api/auth/reset-password", (route) => {
    expect(route.request().postDataJSON()).toEqual({
      token: invitationToken,
      password,
    });
    return route.fulfill({
      json: { detail: "Password reset. Sign in with your new password." },
    });
  });
  await page.goto("/login");
  await page.goto(`/reset-password#token=${invitationToken}`);
  await expect(page.getByText(operator.email, { exact: true })).toBeVisible();
  await page.getByLabel("New password", { exact: true }).fill(password);
  await page
    .getByRole("button", { name: "Reset password", exact: true })
    .click();
  await expect(
    page.getByText("Password reset. Sign in with your new password."),
  ).toBeVisible();
});

test("changes the current password and ends the session", async ({ page }) => {
  await signedIn(page);
  await page.route("**/api/auth/password", (route) => {
    const body = route.request().postDataJSON();
    expect(route.request().headers()["x-csrf-token"]).toBe(
      authSession.csrf_token,
    );
    return route.fulfill(
      body.current_password === password
        ? { json: { detail: "Password changed." } }
        : { status: 400, json: { detail: "Current password is incorrect." } },
    );
  });
  await page.goto("/account");
  await page.getByLabel("Current password", { exact: true }).fill("wrong");
  await page
    .getByLabel("New password", { exact: true })
    .fill("a different long passphrase");
  await page
    .getByRole("button", { name: "Change password", exact: true })
    .click();
  await expect(page.getByText("Current password is incorrect.")).toBeVisible();
  await page.getByLabel("Current password", { exact: true }).fill(password);
  await page
    .getByRole("button", { name: "Change password", exact: true })
    .click();
  await expect(page).toHaveURL(/\/login$/);
});

test("admins create, replace, and revoke invitations and copy reset links", async ({
  page,
}, info) => {
  await signedIn(page);
  let invitations = [
    {
      id: "invite-1",
      email: operator.email,
      role: "operator",
      created_at: authSession.user.created_at,
      expires_at: authSession.expires_at,
      consumed_at: null,
      revoked_at: null as string | null,
    },
  ];
  await page.route("**/api/admin/users", (route) =>
    route.fulfill({ json: [authSession.user, operator] }),
  );
  await page.route("**/api/admin/invitations", (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: invitations });
    expect(route.request().postDataJSON()).toEqual({
      email: operator.email,
      role: "operator",
    });
    return route.fulfill({
      status: 201,
      json: {
        url: `http://127.0.0.1:5173/invite#token=${invitationToken}`,
        expires_at: authSession.expires_at,
      },
    });
  });
  await page.route("**/api/admin/invitations/invite-1", (route) => {
    invitations = invitations.map((item) => ({
      ...item,
      revoked_at: "2026-11-19T00:00:00Z",
    }));
    return route.fulfill({ json: { detail: "Invitation revoked." } });
  });
  await page.route(`**/api/admin/users/${operator.id}/reset-link`, (route) =>
    route.fulfill({
      json: {
        url: `http://127.0.0.1:5173/reset-password#token=${invitationToken}`,
        expires_at: authSession.expires_at,
      },
    }),
  );
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async () => undefined },
    });
  });
  await page.goto("/users");
  await page.getByLabel("Email", { exact: true }).fill(operator.email);
  await page.getByRole("button", { name: "Create invitation" }).click();
  await expect(page.getByLabel("One-time link", { exact: true })).toHaveValue(
    /\/invite#token=/,
  );
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByText("Link copied.")).toBeVisible();
  await page.getByRole("button", { name: "Replace link" }).click();
  await expect(page.getByLabel("One-time link", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Revoke", exact: true }).click();
  await expect(page.getByText("Revoked", { exact: true })).toBeVisible();
  const row = page.getByRole("row").filter({ hasText: operator.display_name });
  await row
    .getByRole("button", { name: "Reset password", exact: true })
    .click();
  await expect(page.getByLabel("One-time link", { exact: true })).toHaveValue(
    /\/reset-password#token=/,
  );
  await screenshot(page, `users-${info.project.name}.png`);
  await fit(page);
});

test("confirms deactivation, reactivates accounts, and changes roles", async ({
  page,
}) => {
  await signedIn(page);
  let user = { ...operator };
  await page.route("**/api/admin/users", (route) =>
    route.fulfill({ json: [authSession.user, user] }),
  );
  await page.route("**/api/admin/invitations", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route(`**/api/admin/users/${operator.id}`, (route) => {
    expect(route.request().headers()["x-csrf-token"]).toBe(
      authSession.csrf_token,
    );
    user = { ...user, ...route.request().postDataJSON() };
    return route.fulfill({ json: user });
  });
  await page.goto("/users");
  const row = page.getByRole("row").filter({ hasText: operator.display_name });
  await row.getByRole("button", { name: "Deactivate", exact: true }).click();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(row.getByText("Active", { exact: true })).toBeVisible();
  await row.getByRole("button", { name: "Deactivate", exact: true }).click();
  await page
    .getByRole("button", { name: "Deactivate account", exact: true })
    .click();
  await expect(row.getByText("Inactive", { exact: true })).toBeVisible();
  await row.getByRole("button", { name: "Reactivate", exact: true }).click();
  await expect(row.getByText("Active", { exact: true })).toBeVisible();
  await page
    .getByRole("combobox", { name: `Role for ${operator.email}` })
    .click();
  await page.getByRole("option", { name: "Admin", exact: true }).click();
  await expect(
    page.getByRole("combobox", { name: `Role for ${operator.email}` }),
  ).toHaveText("Admin");
});

test("operators cannot navigate to user management", async ({ page }) => {
  await mockInspection(page);
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({ json: { ...authSession, user: operator } }),
  );
  await page.goto("/users");
  await expect(
    page.getByRole("button", { name: "Start camera" }),
  ).toBeVisible();
  await expect(page).toHaveURL("/");
  await openNavigation(page);
  await expect(
    page.getByRole("link", { name: "Users", exact: true }),
  ).toHaveCount(0);
});

test("session expiry stops camera tracks and polling and clears old results", async ({
  page,
}) => {
  await signedIn(page);
  let expired = false;
  let polls = 0;
  await page.route("**/api/sensor/status", (route) => {
    polls += 1;
    return route.fulfill(
      expired
        ? { status: 401, json: { detail: "Sign in to continue." } }
        : { json: sensorStatus },
    );
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Start camera" }).click();
  await expect(
    page.getByRole("button", { name: "Capture & analyze" }),
  ).toBeEnabled();
  const stream = await page
    .locator("video")
    .evaluateHandle(
      (video: HTMLVideoElement) => video.srcObject as MediaStream,
    );
  await page.getByRole("button", { name: "Capture & analyze" }).click();
  await expect(page.getByRole("heading", { name: "B1497LK" })).toBeVisible();
  expired = true;
  await expect(page).toHaveURL(/\/login$/);
  expect(
    await stream.evaluate((value) =>
      value.getTracks().every((track) => track.readyState === "ended"),
    ),
  ).toBe(true);
  const stoppedAt = polls;
  await page.waitForTimeout(650);
  expect(polls).toBe(stoppedAt);
  await expect(page.getByRole("heading", { name: "B1497LK" })).toHaveCount(0);
});

test("account navigation releases the live camera", async ({ page }) => {
  await signedIn(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Start camera" }).click();
  await expect(
    page.getByRole("button", { name: "Capture & analyze" }),
  ).toBeEnabled();
  const stream = await page
    .locator("video")
    .evaluateHandle(
      (video: HTMLVideoElement) => video.srcObject as MediaStream,
    );
  await openNavigation(page);
  await page.getByRole("link", { name: "Account", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Your account" }),
  ).toBeVisible();
  expect(
    await stream.evaluate((value) =>
      value.getTracks().every((track) => track.readyState === "ended"),
    ),
  ).toBe(true);
});

test("a signed-out session check preserves a pending invitation preview", async ({
  page,
}) => {
  let finishSession!: () => void;
  let finishPreview!: () => void;
  const sessionGate = new Promise<void>((resolve) => {
    finishSession = resolve;
  });
  const previewGate = new Promise<void>((resolve) => {
    finishPreview = resolve;
  });
  await page.route("**/api/auth/session", async (route) => {
    await sessionGate;
    await route.fulfill({ status: 401, json: { detail: "Sign in" } });
  });
  await page.route("**/api/auth/invitation-preview", async (route) => {
    await previewGate;
    await route.fulfill({
      json: {
        email: operator.email,
        role: "operator",
        expires_at: authSession.expires_at,
      },
    });
  });
  const checked = page.waitForResponse("**/api/auth/session");
  await page.goto(`/invite#token=${invitationToken}`);
  await expect(page.getByText("Checking your link…")).toBeVisible();
  finishSession();
  await (await checked).finished();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  finishPreview();
  await expect(page.getByText(operator.email, { exact: true })).toBeVisible();
});

test("sidebar navigation highlights destinations and supports the keyboard drawer", async ({
  page,
}, info) => {
  await signedIn(page);
  await page.route("**/api/admin/users", (route) =>
    route.fulfill({ json: [authSession.user] }),
  );
  await page.route("**/api/admin/invitations", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Start camera" }),
  ).toBeVisible();
  const menu = page.getByRole("button", { name: "Open navigation menu" });
  if (info.project.name === "desktop") {
    await expect(
      page.getByRole("complementary", { name: "Main sidebar" }),
    ).toBeVisible();
    await expect(menu).toBeHidden();
  } else {
    await expect(
      page.getByRole("complementary", { name: "Main sidebar" }),
    ).toBeHidden();
    await menu.focus();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("dialog", { name: "Navigation", exact: true }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("dialog", { name: "Navigation", exact: true }),
    ).toHaveCount(0);
    await expect(menu).toBeFocused();
    await openNavigation(page);
    await screenshot(page, `navigation-${info.project.name}.png`);
  }
  await expect(
    page.getByRole("link", { name: "Inspection", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: "Users", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Users & invitations" }),
  ).toBeVisible();
  await expect(
    page.getByRole("dialog", { name: "Navigation", exact: true }),
  ).toHaveCount(0);
  await openNavigation(page);
  await expect(
    page.getByRole("link", { name: "Users", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: "Account", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Your account" }),
  ).toBeVisible();
  await expect(
    page.getByRole("dialog", { name: "Navigation", exact: true }),
  ).toHaveCount(0);
  await fit(page);
});

test("resizing to desktop closes the drawer and releases its focus trap", async ({
  page,
}) => {
  await signedIn(page);
  await page.setViewportSize({ width: 638, height: 830 });
  await page.goto("/");
  await openNavigation(page);
  await expect(
    page.getByRole("dialog", { name: "Navigation", exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect(
    page.getByRole("dialog", { name: "Navigation", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("complementary", { name: "Main sidebar" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Account", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Your account" }),
  ).toBeVisible();
});
