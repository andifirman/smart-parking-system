import { expect, test, type Page } from "@playwright/test";
import { anprResult, authSession, sensorStatus } from "../src/test/fixtures";
import type { PlateAttempt, PlateReview } from "../src/lib/api";

const read = anprResult.detections[0];
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const input = (page: Page, mode = "Entry") =>
  page.getByLabel(`${mode} plate`, { exact: true });

test.beforeEach(async ({ page }) => {
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({ json: authSession }),
  );
  await page.route("**/health", (route) =>
    route.fulfill({ json: { status: "ok", models_loaded: true } }),
  );
  await page.route("**/api/sensor/status", (route) =>
    route.fulfill({ json: sensorStatus }),
  );
  await page.route("**/api/anpr", () => {
    throw new Error("Unexpected diagnostic request");
  });
  await page.route("**/api/visits**", () => {
    throw new Error("Unexpected visit request");
  });
});

function captureData(
  id: string,
  status: PlateAttempt["status"] = "READY",
  reads = [[read]],
) {
  const detections = reads.at(-1)!;
  return {
    attempt: {
      id,
      direction: "entry",
      lane: "entry-1",
      status,
      reads,
      plate: status === "READY" ? read.plate_text : null,
      source: status === "READY" ? "ANPR" : null,
    },
    result: { ...anprResult, detection_count: detections.length, detections },
  };
}

async function start(page: Page) {
  await page.goto("/operations");
  await button(page, "Start camera").click();
  await expect(button(page, "Capture plate")).toBeEnabled();
}

test("entry accepts one read, protects correction and retains the original", async ({
  page,
}, info) => {
  let id = "";
  await page.route("**/api/operations/*/capture?*", (route) => {
    const url = new URL(route.request().url());
    expect(url.searchParams.get("direction")).toBe("entry");
    expect(route.request().headers()["x-csrf-token"]).toBe(
      authSession.csrf_token,
    );
    id = url.pathname.split("/")[3];
    return route.fulfill({ json: captureData(id) });
  });
  await page.route("**/api/operations/*/review", (route) => {
    expect(route.request().url()).toContain(id);
    expect(route.request().postDataJSON()).toEqual({
      direction: "entry",
      decision: "verified",
      plate: "B1497LA",
      expected_reads: 1,
    });
    return route.fulfill({
      json: {
        ...captureData(id).attempt,
        source: "CORRECTED",
        plate: "B1497LA",
        status: "VERIFIED",
      },
    });
  });
  await start(page);
  await expect(page.getByText("Upload image")).toHaveCount(0);
  await button(page, "Capture plate").click();
  await expect(page.getByText("Ready for validation")).toBeVisible();
  await button(page, "Correct plate").click();
  await input(page).fill("b-1497 la");
  await expect(page.getByRole("radio", { name: "Exit" })).toBeDisabled();
  await button(page, "Stop camera").click();
  await input(page).press("Enter");
  await expect(page.getByText("CORRECTED · Operator verified")).toBeVisible();
  await expect(page.getByText("B1497LA", { exact: true })).toBeVisible();
  await expect(page.getByText("B1497LK", { exact: true })).toBeVisible();
  await button(page, "Next vehicle").click();
  await expect(input(page)).toHaveValue("");
  await expect(page.getByText("B1497LA", { exact: true })).toHaveCount(0);
  await page.screenshot({
    path: `../../.impeccable/review/operations-${info.project.name}.png`,
    fullPage: true,
  });
});

test("keyboard mode selection, manual verification after model failure and unidentified exit", async ({
  page,
}) => {
  await page.route("**/health", (route) =>
    route.fulfill({ json: { models_loaded: false } }),
  );
  await page.route("**/api/operations/*/review", (route) => {
    const data = route.request().postDataJSON() as PlateReview;
    expect(data.direction).toBe("exit");
    expect(data.expected_reads).toBe(0);
    const verified = data.decision === "verified";
    if (verified) expect(data.plate).toBe("D123BB");
    return route.fulfill({
      json: {
        id: "exit",
        direction: "exit",
        lane: "exit-1",
        reads: [],
        plate: data.plate ?? null,
        source: verified ? "MANUAL" : null,
        status: verified ? "VERIFIED" : "HELD",
      },
    });
  });
  await page.goto("/operations");
  const entry = page.getByRole("radio", { name: "Entry" });
  await entry.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Exit" })).toBeFocused();
  await page.keyboard.press("Space");
  const plate = input(page, "Exit");
  await plate.fill("D!123");
  await plate.press("Enter");
  await expect(plate).toHaveAttribute("aria-invalid", "true");
  await plate.fill("d 123-bb");
  await plate.press("Enter");
  await expect(page.getByText("MANUAL · Operator verified")).toBeVisible();
  await button(page, "Next vehicle").click();
  await button(page, "Cannot verify · Hold exit").click();
  await expect(page.getByText("Exit on hold")).toBeVisible();
});

test("retry belongs to the same vehicle and conflicts stop further reads", async ({
  page,
}, info) => {
  const first = { ...read, status: "REVIEW" as const };
  const other = { ...read, plate_text: "D123AB" };
  let id = "";
  await page.route("**/api/operations/*/capture?*", (route) => {
    const url = new URL(route.request().url());
    if (!id) {
      id = url.pathname.split("/")[3];
      return route.fulfill({ json: captureData(id, "RETRY", [[first]]) });
    }
    expect(url.pathname).toContain(id);
    expect(url.searchParams.get("expected_reads")).toBe("1");
    expect(url.searchParams.get("same_vehicle")).toBe("true");
    return route.fulfill({
      json: captureData(id, "REVIEW", [[first], [other]]),
    });
  });
  await start(page);
  await button(page, "Capture plate").click();
  await button(page, "Retry same vehicle").click();
  await expect(button(page, "Select D123AB")).toBeVisible();
  await expect(button(page, "Retry same vehicle")).toHaveCount(0);
  await expect(input(page)).toHaveValue("");
  await button(page, "Select D123AB").click();
  await expect(input(page)).toHaveValue("D123AB");
  await expect(input(page)).toBeFocused();
  await page.screenshot({
    path: `../../.impeccable/review/conflict-${info.project.name}.png`,
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("another arrival cannot overwrite a draft and a lost session releases the camera", async ({
  page,
}) => {
  let counter = 9;
  let calls = 0;
  await page.route("**/api/sensor/status", (route) =>
    route.fulfill({ json: { ...sensorStatus, event_id: counter } }),
  );
  await page.route("**/api/operations/*/capture?*", (route) => {
    calls++;
    return route.fulfill({ json: captureData("one", "RETRY", [[]]) });
  });
  await start(page);
  await button(page, "Arm sensor").click();
  await expect(button(page, "Disarm sensor")).toBeVisible();
  counter++;
  await expect(button(page, "Retry same vehicle")).toBeVisible();
  await input(page).fill("AB123");
  counter++;
  await expect(page.getByText("Another vehicle detected")).toBeVisible();
  await expect(input(page)).toHaveValue("AB123");
  await expect(button(page, "Retry same vehicle")).toHaveCount(0);
  expect(calls).toBe(1);
  const stream = await page
    .locator("video")
    .evaluateHandle(
      (video) => (video as HTMLVideoElement).srcObject as MediaStream,
    );
  await page.route("**/api/sensor/status", (route) =>
    route.fulfill({ status: 401, json: { detail: "Expired" } }),
  );
  await expect(page).toHaveURL(/\/login$/);
  expect(
    await stream.evaluate((value) =>
      value.getTracks().every((track) => track.readyState === "ended"),
    ),
  ).toBe(true);
  await expect(input(page)).toHaveCount(0);
});

test("cancelled capture cannot replace a newer manual draft", async ({
  page,
}) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/operations/*/capture?*", async (route) => {
    await gate;
    await route.fulfill({ json: captureData("late") });
  });
  await start(page);
  const sent = page.waitForRequest("**/api/operations/*/capture?*");
  await button(page, "Capture plate").click();
  await sent;
  await button(page, "Cancel capture").click();
  await page.getByRole("radio", { name: "Exit" }).click();
  await input(page, "Exit").fill("F12");
  release();
  await expect(input(page, "Exit")).toHaveValue("F12");
  await expect(page.getByText("B1497LK")).toHaveCount(0);
});

test("a failed camera request still permits verified manual entry or denial", async ({
  page,
}) => {
  await page.route("**/api/operations/*/capture?*", (route) =>
    route.fulfill({ status: 503, json: { detail: "Detector unavailable" } }),
  );
  await page.route("**/api/operations/*/review", (route) => {
    const body = route.request().postDataJSON() as PlateReview;
    expect(body.expected_reads).toBe(0);
    const verified = body.decision === "verified";
    if (verified) expect(body.plate).toBe("A123");
    return route.fulfill({
      json: {
        id: "test",
        direction: "entry",
        lane: "entry-1",
        reads: [],
        plate: body.plate ?? null,
        source: verified ? "MANUAL" : null,
        status: verified ? "VERIFIED" : "DENIED",
      },
    });
  });
  await start(page);
  await button(page, "Capture plate").click();
  await expect(page.getByText("Detector unavailable")).toBeVisible();
  await input(page).fill("A123");
  await button(page, "Verify plate").click();
  await expect(page.getByText("MANUAL · Operator verified")).toBeVisible();
  await button(page, "Next vehicle").click();
  await button(page, "Cannot verify · Deny entry").click();
  await expect(page.getByText("Entry denied")).toBeVisible();
  await expect(page.getByText("Ready for validation")).toHaveCount(0);
});
