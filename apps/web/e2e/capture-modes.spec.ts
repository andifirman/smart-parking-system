import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { anprResult, authSession, sensorStatus } from "../src/test/fixtures";

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({ json: authSession }),
  );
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
  await page.route("**/api/anpr", (route) => {
    expect(route.request().headers()["x-csrf-token"]).toBe(
      authSession.csrf_token,
    );
    return route.fulfill({ json: anprResult });
  });
});

async function openNavigation(page: Page) {
  const menu = page.getByRole("button", { name: "Open navigation menu" });
  if (await menu.isVisible()) await menu.click();
}

test("uses explicit keyboard modes, corrects recognized plates and clears prepared plates", async ({
  page,
}, info) => {
  await page.goto("/");
  const entry = page.getByRole("radio", { name: "Entry", exact: true });
  const exit = page.getByRole("radio", { name: "Exit", exact: true });
  await expect(entry).toHaveAttribute("aria-checked", "true");
  await entry.focus();
  await page.keyboard.press("ArrowRight");
  await expect(exit).toBeFocused();
  await page.keyboard.press("Space");
  await expect(exit).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Start camera" }).click();
  await page.getByRole("button", { name: "Capture & analyze" }).click();
  await expect(page.locator('[title="Exit camera capture"]')).toBeVisible();
  await expect(page.getByLabel("Exit plate", { exact: true })).toHaveValue(
    "B1497LK",
  );
  await page.getByLabel("Exit plate", { exact: true }).fill("b 1497 la");
  await page.getByLabel("Exit plate", { exact: true }).press("Enter");
  await expect(
    page.getByRole("status").filter({ hasText: "Exit plate ready: B1497LA" }),
  ).toBeVisible();
  await page.getByLabel("Exit plate", { exact: true }).fill("B!1497LK");
  await expect(
    page.getByText("Exit plate ready:", { exact: false }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Use exit plate", exact: true })
    .click();
  await expect(page.getByLabel("Exit plate", { exact: true })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await page.getByLabel("Exit plate", { exact: true }).fill("d-123-aa");
  await page
    .getByRole("button", { name: "Use exit plate", exact: true })
    .click();
  await expect(
    page.getByText("Exit plate ready: D123AA", { exact: true }),
  ).toBeVisible();
  const directory = resolve("../../.impeccable/review");
  mkdirSync(directory, { recursive: true });
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    return document.fonts.ready;
  });
  await page.screenshot({
    path: resolve(directory, `capture-modes-${info.project.name}.png`),
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await entry.click();
  await expect(page.getByRole("heading", { name: "B1497LK" })).toHaveCount(0);
  await expect(page.getByLabel("Entry plate", { exact: true })).toHaveValue("");
  await expect(
    page.getByText("Exit plate ready: D123AA", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Capture & analyze" }),
  ).toBeEnabled();
});

for (const mode of ["Entry", "Exit"] as const) {
  test(`${mode} permits manual plates without a camera, after request errors and with no detection`, async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("radio", { name: mode, exact: true }).click();
    const input = page.getByLabel(`${mode} plate`, { exact: true });
    await input.fill("B1497LK");
    await page
      .getByRole("button", {
        name: `Use ${mode.toLowerCase()} plate`,
        exact: true,
      })
      .click();
    await expect(
      page.getByText(`${mode} plate ready: B1497LK`, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Plate review only. No parking visit is recorded."),
    ).toBeVisible();
    await page.route("**/api/anpr", (route) =>
      route.fulfill({ status: 503, json: { detail: "Detector unavailable" } }),
    );
    await page.getByRole("button", { name: "Start camera" }).click();
    await page.getByRole("button", { name: "Capture & analyze" }).click();
    await expect(
      page.getByText("Detector unavailable", { exact: true }),
    ).toBeVisible();
    await expect(input).toHaveValue("");
    await input.fill("D123AA");
    await input.press("Enter");
    await expect(
      page.getByText(`${mode} plate ready: D123AA`, { exact: true }),
    ).toBeVisible();
    await page.route("**/api/anpr", (route) =>
      route.fulfill({
        json: { ...anprResult, detections: [], detection_count: 0 },
      }),
    );
    await page.getByRole("button", { name: "Capture & analyze" }).click();
    await expect(
      page.getByText("No plate detected", { exact: true }),
    ).toBeVisible();
    await expect(input).toHaveValue("");
    await input.fill("F123BB");
    await input.press("Enter");
    await expect(
      page.getByText(`${mode} plate ready: F123BB`, { exact: true }),
    ).toBeVisible();
  });
}

test("requires a plate choice for ambiguous recognition and keeps the original evidence", async ({
  page,
}) => {
  await page.route("**/api/anpr", (route) =>
    route.fulfill({
      json: {
        ...anprResult,
        detection_count: 2,
        detections: [
          anprResult.detections[0],
          {
            ...anprResult.detections[0],
            index: 2,
            plate_text: "D123AA",
            status: "REVIEW",
          },
        ],
      },
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Start camera" }).click();
  await page.getByRole("button", { name: "Capture & analyze" }).click();
  await expect(
    page.getByText(
      "Multiple plates detected. Choose one or enter the correct plate.",
    ),
  ).toBeVisible();
  await expect(page.getByLabel("Entry plate", { exact: true })).toHaveValue("");
  await page
    .getByRole("button", { name: "Select D123AA", exact: true })
    .click();
  await expect(page.getByLabel("Entry plate", { exact: true })).toBeFocused();
  await page.getByLabel("Entry plate", { exact: true }).fill("D123AB");
  await page.getByLabel("Entry plate", { exact: true }).press("Enter");
  await expect(
    page.getByText("Entry plate ready: D123AB", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "D123AA", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("REVIEW", { exact: true })).toBeVisible();
});

test("mode changes disarm sensors and ignore a delayed previous analysis", async ({
  page,
}) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let calls = 0;
  await page.route("**/api/anpr", async (route) => {
    calls += 1;
    if (calls === 1) await gate;
    return route.fulfill({
      json: {
        ...anprResult,
        detections: [
          {
            ...anprResult.detections[0],
            plate_text: calls === 1 ? "B1497LK" : "F123BB",
          },
        ],
      },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Start camera" }).click();
  await page.getByRole("button", { name: "Arm sensor", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Disarm sensor", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Capture & analyze" }).click();
  await expect.poll(() => calls).toBe(1);
  await expect(
    page.getByRole("button", { name: "Capture & analyze" }),
  ).toBeDisabled();
  await page.getByRole("radio", { name: "Exit", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Arm sensor", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Capture & analyze" }).click();
  await expect(page.getByLabel("Exit plate", { exact: true })).toHaveValue(
    "F123BB",
  );
  release();
  await expect(
    page.getByText("Entry camera capture", { exact: true }),
  ).toHaveCount(0);
  await expect(page.getByLabel("Exit plate", { exact: true })).toHaveValue(
    "F123BB",
  );
});

test("source changes discard a delayed camera result and stop its stream", async ({
  page,
}) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/anpr", async (route) => {
    await gate;
    return route.fulfill({ json: anprResult });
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
  await expect(page.getByText("Reading plate…", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Upload image", exact: true }).click();
  expect(
    await stream.evaluate((value) =>
      value.getTracks().every((track) => track.readyState === "ended"),
    ),
  ).toBe(true);
  release();
  await expect(page.getByRole("heading", { name: "B1497LK" })).toHaveCount(0);
  await page.getByRole("tab", { name: "Camera", exact: true }).click();
  await expect(page.getByLabel("Entry plate", { exact: true })).toHaveValue("");
  await expect(
    page.getByRole("button", { name: "Start camera" }),
  ).toBeEnabled();
});

test("navigation and session expiry clear mode drafts and release camera tracks", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("radio", { name: "Exit", exact: true }).click();
  await page.getByLabel("Exit plate", { exact: true }).fill("B1497LK");
  await page.getByLabel("Exit plate", { exact: true }).press("Enter");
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
  expect(
    await stream.evaluate((value) =>
      value.getTracks().every((track) => track.readyState === "ended"),
    ),
  ).toBe(true);
  await openNavigation(page);
  await page.getByRole("link", { name: "Inspection", exact: true }).click();
  await expect(page.getByLabel("Entry plate", { exact: true })).toHaveValue("");
  await page.getByRole("button", { name: "Start camera" }).click();
  await expect(
    page.getByRole("button", { name: "Capture & analyze" }),
  ).toBeEnabled();
  const nextStream = await page
    .locator("video")
    .evaluateHandle(
      (video: HTMLVideoElement) => video.srcObject as MediaStream,
    );
  await page.getByLabel("Entry plate", { exact: true }).fill("F123BB");
  await page.route("**/api/sensor/status", (route) =>
    route.fulfill({ status: 401, json: { detail: "Sign in to continue." } }),
  );
  await expect(page).toHaveURL(/\/login$/);
  expect(
    await nextStream.evaluate((value) =>
      value.getTracks().every((track) => track.readyState === "ended"),
    ),
  ).toBe(true);
  await expect(page.getByText("F123BB", { exact: false })).toHaveCount(0);
});
