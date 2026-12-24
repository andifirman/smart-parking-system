import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { anprResult, imageBase64, sensorStatus, authSession } from "../src/test/fixtures";

const image = {
  name: "vehicle.png",
  mimeType: "image/png",
  buffer: Buffer.from(imageBase64, "base64"),
};

test.beforeEach(async ({ page }) => {
  await page.route("**/api/auth/session", (route) => route.fulfill({ json: authSession }));
  await page.route("**/health", (route) =>
    route.fulfill({
      json: {
        status: "ok",
        models_loaded: true,
        devices: { detector: "cpu", recognizer: "cpu" },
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
});

test("uploads, displays recognition evidence, and supports keyboard navigation", async ({
  page,
}) => {
  await page.goto("/");
  const skip = page.getByRole("link", { name: "Skip to inspection" });
  await expect(skip).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await expect(page.getByText("Models ready")).toBeVisible();
  await page.getByRole("tab", { name: "Upload image" }).click();
  await page.getByLabel("Vehicle image", { exact: true }).setInputFiles(image);
  await expect(page.getByAltText("Selected vehicle image")).toBeVisible();
  await page.getByRole("tab", { name: "Camera", exact: true }).click();
  await page.getByRole("tab", { name: "Upload image" }).click();
  await expect(page.getByLabel("Vehicle image", { exact: true })).toHaveValue(
    /vehicle\.png$/,
  );
  await page
    .getByRole("button", { name: "Analyze plate", exact: true })
    .click();
  await expect(page.getByRole("heading", { name: "B1497LK" })).toBeVisible();
  await expect(
    page.getByAltText("Vehicle image with detected license plates"),
  ).toBeVisible();
  await expect(page.getByText("96.0%")).toBeVisible();
  await expect(
    page.getByText(/It does not authorize vehicle entry/),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page
    .getByLabel("Vehicle image", { exact: true })
    .setInputFiles({ ...image, name: "next-vehicle.png" });
  await expect(page.getByAltText("Selected vehicle image")).toBeVisible();
  await expect(page.getByRole("heading", { name: "B1497LK" })).toBeVisible();
});

test("shows missing models, request errors, and no-detection results", async ({
  page,
}) => {
  await page.route("**/health", (route) =>
    route.fulfill({
      json: {
        status: "degraded",
        models_loaded: false,
        detail: "Missing detector",
      },
    }),
  );
  await page.route("**/api/anpr", (route) =>
    route.fulfill({
      status: 503,
      json: { detail: "Detector missing. Package the model first." },
    }),
  );
  await page.goto("/");
  await expect(
    page.getByText("Recognition models are unavailable"),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Upload image" }).click();
  await page.getByLabel("Vehicle image", { exact: true }).setInputFiles(image);
  await page
    .getByRole("button", { name: "Analyze plate", exact: true })
    .click();
  await expect(
    page.getByText("Detector missing. Package the model first."),
  ).toBeVisible();
  await page.route("**/api/anpr", (route) =>
    route.fulfill({
      json: { ...anprResult, detections: [], detection_count: 0 },
    }),
  );
  await page
    .getByRole("button", { name: "Analyze plate", exact: true })
    .click();
  await expect(
    page.getByText("No plate detected", { exact: true }),
  ).toBeVisible();
});

test("captures from the webcam and releases its tracks on close", async ({
  page,
}, testInfo) => {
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
  await expect(page.getByRole("heading", { name: "B1497LK" })).toBeInViewport();
  const directory = resolve("../../.impeccable/review");
  mkdirSync(directory, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: resolve(directory, `camera-${testInfo.project.name}.png`),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Stop camera" }).click();
  expect(
    await stream.evaluate((value) =>
      value.getTracks().every((track) => track.readyState === "ended"),
    ),
  ).toBe(true);
  await expect(
    page.getByRole("button", { name: "Start camera" }),
  ).toBeEnabled();
});

test("sensor triggers once per new event and recovers after a backend restart", async ({
  page,
}) => {
  let eventId = 8;
  let analyses = 0;
  await page.route("**/api/sensor/status", (route) =>
    route.fulfill({ json: { ...sensorStatus, event_id: eventId } }),
  );
  await page.route("**/api/sensor/simulate", (route) => {
    eventId += 1;
    return route.fulfill({ json: { ...sensorStatus, event_id: eventId } });
  });
  await page.route("**/api/anpr", (route) => {
    analyses += 1;
    return route.fulfill({ json: anprResult });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Start camera" }).click();
  await page.getByRole("button", { name: "Arm sensor", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Disarm sensor" }),
  ).toBeVisible();
  expect(analyses).toBe(0);
  await page.getByRole("button", { name: "Simulate vehicle" }).click();
  await expect.poll(() => analyses).toBe(1);
  // Observe repeated polling with the same event id, rather than relying on a sleep.
  await page.waitForResponse("**/api/sensor/status");
  await page.waitForResponse("**/api/sensor/status");
  expect(analyses).toBe(1);
  eventId = 0;
  await page.waitForResponse("**/api/sensor/status");
  await page.waitForResponse("**/api/sensor/status");
  await page.getByRole("button", { name: "Simulate vehicle" }).click();
  await expect.poll(() => analyses).toBe(2);
});

test("does not overlap recognition when a second sensor event arrives", async ({
  page,
}) => {
  let eventId = 0;
  let analyses = 0;
  let finish!: () => void;
  const waiting = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await page.route("**/api/sensor/status", (route) =>
    route.fulfill({ json: { ...sensorStatus, event_id: eventId } }),
  );
  await page.route("**/api/anpr", async (route) => {
    analyses += 1;
    await waiting;
    await route.fulfill({ json: anprResult });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Start camera" }).click();
  await page.getByRole("button", { name: "Arm sensor", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Disarm sensor" }),
  ).toBeVisible();
  eventId = 1;
  await expect.poll(() => analyses).toBe(1);
  eventId = 2;
  await page.waitForResponse("**/api/sensor/status");
  await page.waitForResponse("**/api/sensor/status");
  expect(analyses).toBe(1);
  await expect(
    page.getByRole("button", { name: "Capture & analyze" }),
  ).toBeDisabled();
  finish();
  await expect(page.getByRole("heading", { name: "B1497LK" })).toBeVisible();
});

test("inspection workspace fits the viewport", async ({ page }, testInfo) => {
  await page.goto("/");
  await expect(page.getByText("Models ready")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect(
    page.getByRole("button", { name: "Start camera" }),
  ).toBeInViewport();
  await expect(
    page.getByRole("heading", { name: "Latest recognition" }),
  ).toBeInViewport();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const directory = resolve("../../.impeccable/review");
  mkdirSync(directory, { recursive: true });
  await page.screenshot({
    path: resolve(directory, `${testInfo.project.name}.png`),
    fullPage: true,
  });
});

test("switching to upload stops the camera and disarms the sensor", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start camera" }).click();
  await page.getByRole("button", { name: "Arm sensor", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Disarm sensor" }),
  ).toBeVisible();
  const stream = await page
    .locator("video")
    .evaluateHandle(
      (video: HTMLVideoElement) => video.srcObject as MediaStream,
    );
  await page.getByRole("tab", { name: "Upload image" }).click();
  expect(
    await stream.evaluate((value) =>
      value.getTracks().every((track) => track.readyState === "ended"),
    ),
  ).toBe(true);
  await page.getByRole("tab", { name: "Camera", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Start camera" }),
  ).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "Arm sensor", exact: true }),
  ).toBeDisabled();
});
