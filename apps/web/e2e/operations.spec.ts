import { expect, test, type Page } from "@playwright/test";
import { anprResult, authSession, sensorStatus } from "../src/test/fixtures";
import type { PlateAttempt, PlateReview } from "../src/lib/api";

const read = anprResult.detections[0];
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const input = (page: Page, mode = "Entry") =>
  page.getByLabel(`${mode} plate`, { exact: true });

test.beforeEach(async ({ page }) => {
  await page.route("**/api/operations/cash-review*", (route) =>
    route.fulfill({ json: { status: "clear" } }),
  );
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
  await page.route("**/api/visits?*", (route) =>
    route.fulfill({
      json: { inside: 0, pending_entry: 0, items: [], has_more: false },
    }),
  );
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
  await page.route("**/api/operations/*/review", (route) =>
    route.fulfill({
      json: {
        ...captureData(id, "VERIFIED", [[first], [other]]).attempt,
        plate: first.plate_text,
        source: "ANPR",
      },
    }),
  );
  await button(page, "Select " + first.plate_text).click();
  await button(page, "Verify plate").click();
  await expect(page.getByText("ANPR · Operator verified")).toBeVisible();
  await expect(
    page.getByAltText("Captured vehicle with detected plates"),
  ).toHaveCount(0);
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
  counter = 0;
  await page.waitForResponse("**/api/sensor/status");
  await page.waitForResponse("**/api/sensor/status");
  expect(calls).toBe(0);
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

test("a lost entry response retries the original command without a second opening", async ({
  page,
}) => {
  let command: unknown;
  let id = "";
  await page.route("**/api/operations/*/capture?*", (route) => {
    id = new URL(route.request().url()).pathname.split("/")[3];
    return route.fulfill({ json: captureData(id) });
  });
  await page.route("**/api/operations/*/entry", (route) => {
    const request = route.request();
    expect(request.url()).toContain(id);
    expect(request.headers()["x-csrf-token"]).toBe(authSession.csrf_token);
    const body = request.postDataJSON();
    if (!command) {
      expect(body).toEqual({
        request_id: expect.any(String),
        lane: "entry-1",
        direction: "entry",
        plate: "B1497LK",
      });
      command = body;
      return route.abort("failed");
    }
    expect(body).toEqual(command);
    return route.fulfill({
      json: {
        ...body,
        attempt_id: id,
        visit_id: "7e088e4d-2064-4039-a6c3-2f15d1bbaba0",
        state: "PENDING_ENTRY",
        version: 1,
        entry_pricing: "regular",
        opening_authorized: false,
        simulation_enabled: true,
      },
    });
  });
  const visitUrl = "**/api/visits/7e088e4d-2064-4039-a6c3-2f15d1bbaba0";
  await page.route(visitUrl, (route) =>
    route.fulfill({ json: { state: "PENDING_ENTRY", version: 1 } }),
  );
  await page.route(visitUrl + "/simulate-entry", (route) => {
    const body = route.request().postDataJSON();
    expect(["timeout", "reversed"]).toContain(body.outcome);
    return route.fulfill({
      json:
        body.outcome === "timeout"
          ? { state: "PENDING_ENTRY", version: 1, entry_review: body }
          : { state: "CANCELLED", version: 2 },
    });
  });
  await start(page);
  await button(page, "Capture plate").click();
  await button(page, "Authorize entry").click();
  await expect(page.getByText("Review required")).toBeVisible();
  await button(page, "Retry entry check").click();
  await expect(page.getByText("Entry already recorded")).toBeVisible();
  await expect(page.getByText(/No new opening authorized/)).toBeVisible();
  await expect(button(page, "Authorize entry")).toHaveCount(0);
  await expect(button(page, "Correct plate")).toHaveCount(0);
  await button(page, "Simulate timeout").click();
  await expect(page.getByText(/Passage timed out/)).toBeVisible();
  await expect(button(page, "Next vehicle")).toHaveCount(0);
  await expect(button(page, "Simulate timeout")).toHaveCount(0);
  await button(page, "Vehicle reversed").click();
  await expect(page.getByText("Entry cancelled")).toBeVisible();
  await expect(page.getByText(/No parking charge/)).toBeVisible();
  await button(page, "Next vehicle").click();
  await expect(input(page)).toHaveValue("");
});

test("a verified manual entry stays in review on conflict and only commits once", async ({
  page,
}, info) => {
  let calls = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/operations/*/review", (route) => {
    const { plate, direction } = route.request().postDataJSON();
    return route.fulfill({
      json: {
        id: new URL(route.request().url()).pathname.split("/")[3],
        direction,
        lane: `${direction}-1`,
        reads: [],
        status: "VERIFIED",
        plate,
        source: "MANUAL",
      },
    });
  });
  await page.route("**/api/operations/*/entry", async (route) => {
    const data = route.request().postDataJSON();
    expect(data.plate).toBe("B789CK");
    if (++calls === 1)
      return route.fulfill({
        status: 409,
        json: {
          detail: "Review the existing parking visit before continuing.",
        },
      });
    await gate;
    await route.fulfill({
      json: {
        ...data,
        attempt_id: new URL(route.request().url()).pathname.split("/")[3],
        visit_id: "54103820-357f-4a2c-9df3-f6016d366ab8",
        state: "PENDING_ENTRY",
        version: 1,
        entry_pricing: "member",
        opening_authorized: true,
        simulation_enabled: true,
      },
    });
  });
  let passage: unknown;
  await page.route(
    "**/api/visits/54103820-357f-4a2c-9df3-f6016d366ab8/simulate-entry",
    (route) => {
      const body = route.request().postDataJSON();
      expect(route.request().headers()["x-csrf-token"]).toBe(
        authSession.csrf_token,
      );
      expect(body).toEqual({
        request_id: expect.any(String),
        expected_version: 1,
        outcome: "passed",
      });
      if (!passage) {
        passage = body;
        return route.abort("failed");
      }
      expect(body).toEqual(passage);
      return route.fulfill({
        json: {
          state: "ACTIVE",
          version: 2,
          entered_at: "2025-01-01T17:00:03Z",
          entry_snapshot: {
            rate: { name: "Daily", pricing_type: "flat", amount_rupiah: 5000 },
            benefit: { benefit_type: "percentage", benefit_value: 25 },
          },
        },
      });
    },
  );
  await page.goto("/operations");
  await input(page).fill("b 789-ck");
  await input(page).press("Enter");
  await button(page, "Authorize entry").click();
  await expect(page.getByText("Review required")).toBeVisible();
  await expect(page.getByRole("alert")).toContainText(
    "Review the existing parking visit",
  );
  await expect(page.getByText("B789CK")).toBeVisible();
  await button(page, "Retry entry check").click();
  await expect(page.getByText("Checking entry…")).toBeVisible();
  await expect(button(page, "Authorize entry")).toBeDisabled();
  await expect(button(page, "Next vehicle")).toHaveCount(0);
  release();
  await expect(
    page.getByText("Entry authorized", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/Member benefit available/)).toBeVisible();
  await expect(page.getByText(/Pending entry\./)).toBeVisible();
  await page.screenshot({
    path: `../../.impeccable/review/entry-${info.project.name}.png`,
    fullPage: true,
  });
  await expect(button(page, "Next vehicle")).toHaveCount(0);
  await button(page, "Vehicle crossed").click();
  await expect(button(page, "Vehicle reversed")).toHaveCount(0);
  await button(page, "Retry saved outcome").click();
  await expect(page.getByText("Visit active")).toBeVisible();
  await expect(page.getByText(/2 Jan 2025.*00:00 WIB/)).toBeVisible();
  await expect(page.getByText(/Daily.*5.000 per visit/)).toBeVisible();
  await expect(page.getByText("25% off per visit")).toBeVisible();
  await expect(button(page, "Vehicle crossed")).toHaveCount(0);
  await button(page, "Next vehicle").click();
  await page.getByRole("radio", { name: "Exit" }).click();
  await input(page, "Exit").fill("B789CK");
  await input(page, "Exit").press("Enter");
  await expect(page.getByText("Ready for validation")).toBeVisible();
  await expect(button(page, "Authorize entry")).toHaveCount(0);
  expect(calls).toBe(2);
});

test("a wrong exit read can be corrected before checkout review and rechecked after payment", async ({
  page,
}, info) => {
  let id = "";
  await page.route("**/api/operations/*/capture?*", (route) => {
    const url = new URL(route.request().url());
    expect(url.searchParams.get("direction")).toBe("exit");
    id = url.pathname.split("/")[3];
    const data = captureData(id);
    return route.fulfill({
      json: {
        ...data,
        attempt: { ...data.attempt, direction: "exit", lane: "exit-1" },
      },
    });
  });
  await page.route("**/api/operations/*/review", (route) => {
    expect(route.request().postDataJSON()).toEqual({
      direction: "exit",
      plate: "B1497LA",
      decision: "verified",
      expected_reads: 1,
    });
    return route.fulfill({
      json: {
        ...captureData(id).attempt,
        direction: "exit",
        lane: "exit-1",
        plate: "B1497LA",
        status: "VERIFIED",
        source: "CORRECTED",
      },
    });
  });
  const entry = {
    id: "3802d574-49dc-4d8e-8194-e62bc8ae9fb4",
    lane: "entry-1",
    plate: "B1497LA",
    entered_at: "2025-01-01T17:00:00Z",
    entry_snapshot: {
      rate: { name: "Daily", pricing_type: "flat", amount_rupiah: 5000 },
      benefit: { benefit_type: "free" },
    },
  };
  const event = {
    request_id: "83f42977-d22a-46f1-8016-53808cd073d7",
    occurred_at: "2025-01-02T05:30:00Z",
  };
  const replies = [
    { action: "checkout", visit: { ...entry, state: "ACTIVE" } },
    {
      action: "resume_checkout",
      visit: { ...entry, state: "CHECKOUT_PENDING" },
      event: { ...event, command: "confirm_checkout" },
    },
    {
      action: "verify_settlement",
      visit: { ...entry, state: "AWAITING_DEPARTURE" },
      event: { ...event, command: "settle_checkout" },
    },
  ];
  await page.route("**/api/operations/*/exit", (route) => {
    expect(route.request().url()).toContain(id);
    expect(route.request().headers()["x-csrf-token"]).toBe(
      authSession.csrf_token,
    );
    const body = route.request().postDataJSON();
    expect(body).toEqual({
      direction: "exit",
      lane: "exit-1",
      plate: expect.any(String),
    });
    if (body.plate === "B1497LK")
      return route.fulfill({ json: { action: "unmatched" } });
    expect(body.plate).toBe("B1497LA");
    return route.fulfill({
      json: {
        ...replies.shift(),
        registered_plate: "B1497LA",
        customer_name: "Ayu",
        entry_attempt: { source: "CORRECTED", reads: [[read]] },
      },
    });
  });
  await start(page);
  await page.getByRole("radio", { name: "Exit" }).click();
  await button(page, "Capture plate").click();
  await button(page, "Find open visit").click();
  await expect(page.getByText("Exit on hold")).toBeVisible();
  await expect(page.getByText("No open visit")).toBeVisible();
  await button(page, "Correct plate").click();
  await expect(page.getByText("No open visit")).toHaveCount(0);
  await input(page, "Exit").fill("b 1497-la");
  await button(page, "Verify plate").click();
  await button(page, "Find open visit").click();
  await expect(page.getByText("Checkout review")).toBeVisible();
  await expect(page.getByText("Registered B1497LA · Ayu")).toBeVisible();
  await expect(page.getByText(/Read B1497LK · ACCEPT/)).toBeVisible();
  await expect(page.getByText(/2 Jan 2025.*00:00 WIB/)).toBeVisible();
  await expect(page.getByText("Free parking")).toBeVisible();
  await page.screenshot({
    path: `../../.impeccable/review/exit-${info.project.name}.png`,
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await button(page, "Recheck visit").click();
  await expect(page.getByText("Resume checkout")).toBeVisible();
  await expect(page.getByText("Checkout event #83f42977")).toBeVisible();
  await button(page, "Recheck visit").click();
  await expect(page.getByText("Settlement recorded")).toBeVisible();
  await expect(page.getByText(/Do not charge again/)).toBeVisible();
  await expect(page.getByText("Terms at entry")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /checkout|payment|authorize/i }),
  ).toHaveCount(0);
  await button(page, "Next vehicle").click();
  await expect(input(page, "Exit")).toHaveValue("");
  await expect(page.getByText(/Ayu|Settlement recorded/)).toHaveCount(0);
});

test("manual exit stays on hold for pending entry or disputed identity and clears stale evidence after failure", async ({
  page,
}) => {
  await page.route("**/api/operations/*/review", (route) =>
    route.fulfill({
      json: {
        id: "exit",
        direction: "exit",
        lane: "exit-1",
        plate: "D123BB",
        source: "MANUAL",
        status: "VERIFIED",
        reads: [],
      },
    }),
  );
  const visit = {
    id: "b689fdf6-a23f-467d-95bf-7fd4b7df173e",
    lane: "entry-1",
    plate: "D123BB",
    state: "PENDING_ENTRY",
    entry_review: { outcome: "timeout" },
  };
  const results = [
    { action: "recover_entry", visit },
    { action: "ambiguous", visit, registered_plate: "D456CC" },
  ];
  await page.route("**/api/operations/*/exit", (route) => {
    expect(route.request().postDataJSON().plate).toBe("D123BB");
    return results.length
      ? route.fulfill({ json: results.shift() })
      : route.fulfill({
          status: 409,
          json: { detail: "Review this attempt." },
        });
  });
  await page.goto("/operations");
  await page.getByRole("radio", { name: "Exit" }).click();
  await input(page, "Exit").fill("D123BB");
  await button(page, "Verify plate").click();
  await button(page, "Find open visit").click();
  await expect(page.getByText("Entry still pending")).toBeVisible();
  await expect(page.getByText(/Recorded outcome · timeout/)).toBeVisible();
  await button(page, "Recheck visit").click();
  await expect(page.getByText("Conflicting identities")).toBeVisible();
  await expect(page.getByText("Registered D456CC")).toBeVisible();
  await button(page, "Recheck visit").click();
  await expect(page.getByText("Review this attempt.")).toBeVisible();
  await expect(page.getByText("Registered D456CC")).toHaveCount(0);
});

test("checkout reuses a lost request, shows server totals and requires verified cancellation", async ({
  page,
}, info) => {
  const visit = {
    id: "3802d574-49dc-4d8e-8194-e62bc8ae9fb4",
    plate: "D123BB",
    lane: "entry-1",
    entered_at: "2025-01-01T01:00:00Z",
    entry_snapshot: {
      rate: {
        name: "Hourly",
        pricing_type: "duration",
        duration_value: 1,
        duration_unit: "hours",
        amount_rupiah: 5000,
      },
      benefit: { benefit_type: "percentage", benefit_value: 25 },
    },
  };
  let version = 2;
  let previous: Record<string, unknown> | undefined;
  const bill = {
    id: "",
    visit_id: visit.id,
    confirmed_at: "2025-01-01T02:59:00Z",
    billable_microseconds: 7140000000,
    regular_rupiah: 10000,
    discount_rupiah: 2500,
    payable_rupiah: 7500,
  };
  const exit = { plate: visit.plate, direction: "exit", lane: "exit-1" };
  await page.route("**/api/operations/*/review", (route) =>
    route.fulfill({
      json: {
        ...exit,
        id: "exit",
        status: "VERIFIED",
        source: "MANUAL",
        reads: [],
      },
    }),
  );
  await page.route("**/api/operations/*/exit", (route) =>
    route.fulfill({
      json: {
        action: version === 3 ? "resume_checkout" : "checkout",
        visit: {
          ...visit,
          version,
          state: version === 3 ? "CHECKOUT_PENDING" : "ACTIVE",
        },
        can_cancel: version === 3,
        checkout: version === 3 ? bill : null,
      },
    }),
  );
  await page.route("**/api/operations/*/checkout", (route) => {
    const data = route.request().postDataJSON();
    expect(data).toEqual({
      ...exit,
      expected_version: 2,
      visit_id: visit.id,
      request_id: expect.any(String),
    });
    expect(route.request().headers()["x-csrf-token"]).toBe(
      authSession.csrf_token,
    );
    if (!previous) {
      previous = data;
      version = 3;
      bill.id = data.request_id;
      return route.abort("failed");
    }
    expect(data).toEqual(previous);
    return route.fulfill({
      json: { state: "CHECKOUT_PENDING", version, checkout: bill },
    });
  });
  await page.route("**/api/operations/*/checkout/cancel", (route) => {
    const data = route.request().postDataJSON();
    expect(data).toEqual({
      ...exit,
      expected_version: 3,
      visit_id: visit.id,
      checkout_id: bill.id,
      request_id: expect.any(String),
      unpaid_confirmed: true,
      reason: "Staying longer",
    });
    expect(data.request_id).not.toBe(bill.id);
    version = 4;
    return route.fulfill({
      json: { state: "ACTIVE", version, checkout: bill },
    });
  });
  await page.goto("/operations");
  await page.getByRole("radio", { name: "Exit" }).click();
  await input(page, "Exit").fill(visit.plate);
  await button(page, "Verify plate").click();
  await button(page, "Find open visit").click();
  await button(page, "Confirm checkout").click();
  await button(page, "Retry checkout request").click();
  const frozen = page.getByRole("region", { name: "Frozen bill" });
  await expect(page.getByText(/Hourly.*5.000 per hour/)).toBeVisible();
  await expect(frozen).toContainText("1h 59m 0s");
  await expect(frozen).toContainText(/10.000.*2.500.*7.500/);
  await expect(button(page, "Confirm checkout")).toHaveCount(0);
  await page.screenshot({
    path: `../../.impeccable/review/checkout-${info.project.name}.png`,
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await button(page, "Cancel checkout").click();
  await page.getByLabel("Cancellation reason").fill("Staying longer");
  await expect(button(page, "Confirm cancellation")).toBeDisabled();
  await page.getByRole("checkbox", { name: /verified no payment/ }).click();
  await button(page, "Confirm cancellation").click();
  await expect(button(page, "Confirm checkout")).toBeVisible();
  await expect(frozen).toHaveCount(0);
  expect(version).toBe(4);
});

for (const scenario of ["free", "retry", "reload", "handover"]) {
  const amount = scenario === "free" ? 0 : 5000;
  test(`parking receipt for Rp${amount} grants no repeat opening after ${scenario}`, async ({
    page,
  }) => {
    const plate = "B1497LK";
    const visit = { id: "current-visit", plate, lane: "entry-1" };
    const bill = {
      id: "027a2171-51b2-4a05-9c43-d215848c3a1c",
      visit_id: visit.id,
      confirmed_at: "2025-01-01T02:00:00Z",
      billable_microseconds: 3600000000,
      regular_rupiah: 5000,
      discount_rupiah: 5000 - amount,
      payable_rupiah: amount,
    };
    const receipt = {
      checkout_id: bill.id,
      request_id: "zero-reference",
      method: amount ? "CASH" : "NO_PAYMENT_REQUIRED",
      amount_rupiah: amount,
      actor_name: "Ayu",
      settled_at: bill.confirmed_at,
    };
    let action = "checkout";
    let reservation: Record<string, unknown> | undefined;
    let reported = false;
    const status = () =>
      reported ? "reported" : reservation ? "reserved" : "clear";
    await page.route("**/api/operations/cash-review*", (route) => {
      const scoped = new URL(route.request().url()).searchParams.get(
        "checkout_id",
      );
      if (scoped) expect(scoped).toBe(bill.id);
      const value = action === "verify_settlement" ? "settled" : status();
      return route.fulfill({
        json: { status: scoped ? value : reservation ? "reserved" : "clear" },
      });
    });
    await page.route("**/api/operations/*/review", (route) =>
      route.fulfill({
        json: {
          id: "exit",
          direction: "exit",
          lane: "exit-1",
          status: "VERIFIED",
          source: "MANUAL",
          reads: [],
          plate,
        },
      }),
    );
    await page.route("**/api/operations/*/exit", (route) => {
      const settled = action === "verify_settlement";
      const pending = action === "resume_checkout";
      return route.fulfill({
        json: {
          action,
          visit: {
            ...visit,
            version: settled ? 4 : pending ? 3 : 2,
            state: settled
              ? "AWAITING_DEPARTURE"
              : pending
                ? "CHECKOUT_PENDING"
                : "ACTIVE",
          },
          checkout: pending || settled ? bill : null,
          can_cancel: pending && !reservation,
          cash_reference: pending && !reported ? reservation?.request_id : null,
          cash_status: pending && reservation ? status() : null,
          receipt: settled ? receipt : null,
        },
      });
    });
    await page.route("**/api/operations/*/checkout", (route) => {
      action = amount ? "resume_checkout" : "verify_settlement";
      return route.fulfill({
        json: {
          checkout: bill,
          opening_authorized: !amount,
          receipt: amount ? null : receipt,
        },
      });
    });
    await page.route("**/api/operations/*/checkout/reserve", (route) => {
      expect(amount).toBeGreaterThan(0);
      expect(reservation).toBeUndefined();
      reservation = route.request().postDataJSON();
      expect(reservation).toEqual({
        direction: "exit",
        lane: "exit-1",
        plate,
        expected_version: 3,
        visit_id: visit.id,
        request_id: expect.any(String),
        checkout_id: bill.id,
        amount_rupiah: amount,
      });
      return route.fulfill({ json: reservation });
    });
    await page.route("**/api/operations/*/checkout/settle", (route) => {
      expect(route.request().postDataJSON()).toEqual({
        ...reservation,
        cash_received: true,
      });
      expect(route.request().headers()["x-csrf-token"]).toBe(
        authSession.csrf_token,
      );
      if (action !== "verify_settlement") {
        receipt.request_id = route.request().postDataJSON().request_id;
        if (scenario === "handover") {
          reported = true;
          return route.fulfill({
            status: 503,
            json: { detail: "Receipt storage failed" },
          });
        }
        action = "verify_settlement";
        return route.abort("failed");
      }
      return route.fulfill({
        json: { checkout: bill, opening_authorized: false, receipt },
      });
    });
    const reason = "Matched cash in the drawer with the outgoing cashier";
    await page.route("**/api/operations/*/checkout/reconcile", (route) => {
      expect(route.request().headers()["x-csrf-token"]).toBe("new-session");
      expect(route.request().postDataJSON()).toEqual({
        ...reservation,
        request_id: undefined,
        cash_received: true,
        reason,
      });
      expect(route.request().postDataJSON()).not.toHaveProperty("request_id");
      action = "verify_settlement";
      return route.fulfill({
        json: { checkout: bill, opening_authorized: false, receipt },
      });
    });
    async function verifyExit() {
      await page.getByRole("radio", { name: "Exit" }).click();
      await input(page, "Exit").fill(plate);
      await button(page, "Verify plate").click();
      await button(page, "Find open visit").click();
    }
    await page.goto("/operations");
    await verifyExit();
    await button(page, "Confirm checkout").click();
    if (amount) {
      await button(page, "Start cash collection").click();
      const confirm = button(page, "Confirm cash received");
      await expect(confirm).toBeDisabled();
      await expect(button(page, "Cancel checkout")).toHaveCount(0);
      await page
        .getByRole("checkbox", { name: /I received the full.*5\.000/ })
        .click();
      await confirm.click();
      await expect(page.getByText(/Payment status unknown/)).toBeVisible();
      if (scenario === "retry") {
        await button(page, "Retry cash confirmation").click();
      } else {
        if (scenario === "handover") {
          await page.route("**/api/auth/session", (route) =>
            route.fulfill({
              json: {
                ...authSession,
                csrf_token: "new-session",
                user: {
                  ...authSession.user,
                  id: "other",
                  display_name: "Other operator",
                },
              },
            }),
          );
        }
        await page.reload();
        await expect(
          page.getByText(
            scenario === "handover"
              ? "Cash review required"
              : "Cash receipt recorded",
          ),
        ).toBeVisible();
        await expect(page.getByText(plate)).toHaveCount(0);
        await expect(button(page, "Retry cash confirmation")).toHaveCount(0);
        if (scenario === "handover") {
          expect(
            await page.evaluate(() =>
              sessionStorage.getItem("parking:cash-review"),
            ),
          ).toBeNull();
        }
        await verifyExit();
        if (scenario === "handover") {
          await expect(page.getByText(/Cash reported received/)).toBeVisible();
          await expect(button(page, "Start cash collection")).toHaveCount(0);
          await expect(button(page, "Cancel checkout")).toHaveCount(0);
          const reconcile = button(page, "Reconcile cash received");
          await expect(reconcile).toBeDisabled();
          await page
            .getByRole("checkbox", { name: /already received/ })
            .click();
          await expect(reconcile).toBeDisabled();
          await page.getByLabel("How did you verify the cash?").fill(reason);
          await reconcile.click();
        }
      }
    } else {
      await expect(
        page.getByText("Exit authorized", { exact: true }),
      ).toBeVisible();
      await button(page, "Recheck visit").click();
    }
    const proof = page.getByRole("region", { name: "Parking receipt" });
    await expect(proof).toContainText(
      amount ? /Cash received.*5\.000/ : /No payment required.*0/,
    );
    await expect(proof).toContainText("No new opening authorized");
    await expect(button(page, "Start cash collection")).toHaveCount(0);
    await expect(button(page, "Cancel checkout")).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });
}

test("a paid exit needs a fresh position check after fault and timeout and completes once", async ({
  page,
}) => {
  const plate = "B1497LK";
  const receipt = {
    request_id: "settlement",
    method: "CASH",
    amount_rupiah: 10000,
    actor_name: "Ayu",
    settled_at: "2025-01-01T03:01:00Z",
  };
  const checkout = {
    id: "checkout",
    confirmed_at: "2025-01-01T02:59:00Z",
    billable_microseconds: 7140000000,
    regular_rupiah: 10000,
    discount_rupiah: 0,
    payable_rupiah: 10000,
  };
  let version = 4;
  let command = "settle_checkout";
  let lost: unknown;
  function state() {
    const completed = command === "confirm_departure";
    return {
      action: completed ? "completed" : "verify_settlement",
      simulation_enabled: !completed,
      event: completed ? null : { command, request_id: String(version) },
      visit: {
        id: "visit",
        version,
        plate,
        lane: "entry-1",
        state: completed ? "COMPLETED" : "AWAITING_DEPARTURE",
        entered_at: "2025-01-01T01:00:00Z",
        actual_microseconds: completed ? 7380000000 : null,
        departed_at: completed ? "2025-01-01T03:03:00Z" : null,
      },
      checkout,
      receipt,
    };
  }
  await page.route("**/api/operations/*/review", (route) =>
    route.fulfill({
      json: {
        id: "exit",
        direction: "exit",
        lane: "exit-1",
        reads: [],
        plate,
        status: "VERIFIED",
        source: "MANUAL",
      },
    }),
  );
  await page.route("**/api/operations/*/exit", (route) =>
    route.fulfill({ json: state() }),
  );
  await page.route("**/api/operations/*/simulate-departure", (route) => {
    const body = route.request().postDataJSON();
    expect(route.request().headers()["x-csrf-token"]).toBe(
      authSession.csrf_token,
    );
    if (lost) {
      expect(body).toEqual(lost);
      return route.fulfill({ json: state() });
    }
    const outcome = ["fault", "opened", "timeout", "opened", "passed"][
      version - 4
    ];
    expect(body).toEqual({
      request_id: expect.any(String),
      expected_version: version,
      visit_id: "visit",
      settlement_id: receipt.request_id,
      direction: "exit",
      lane: "exit-1",
      plate,
      outcome,
      verified_position:
        outcome === "opened"
          ? "same_vehicle_waiting"
          : outcome === "passed"
            ? "departed"
            : undefined,
    });
    command = outcome === "passed" ? "confirm_departure" : `exit_${outcome}`;
    version++;
    if (outcome === "passed") {
      lost = body;
      return route.abort("failed");
    }
    return route.fulfill({ json: state() });
  });
  await page.goto("/operations");
  await page.getByRole("radio", { name: "Exit" }).click();
  await input(page, "Exit").fill(plate);
  await button(page, "Verify plate").click();
  await button(page, "Find open visit").click();
  await expect(button(page, "Simulate opening")).toBeDisabled();
  await button(page, "Simulate barrier fault").click();
  for (const title of ["Barrier fault", "Departure timed out"]) {
    await expect(page.getByText(title, { exact: true })).toBeVisible();
    await expect(page.getByText(/visit remains open/)).toBeVisible();
    await expect(button(page, "Start cash collection")).toHaveCount(0);
    await expect(button(page, "Retry opening")).toBeDisabled();
    await page.getByRole("radio", { name: /same vehicle is waiting/ }).check();
    await expect(button(page, "Confirm departure")).toBeDisabled();
    await button(page, "Retry opening").click();
    await expect(page.getByText("Simulated barrier open")).toBeVisible();
    await expect(button(page, "Confirm departure")).toBeDisabled();
    if (title === "Barrier fault")
      await button(page, "Simulate timeout").click();
  }
  await page.getByRole("radio", { name: /crossed the exit/ }).check();
  await button(page, "Confirm departure").click();
  await button(page, "Retry departure event").click();
  await expect(page.getByText("Visit completed")).toBeVisible();
  const bill = page.getByRole("region", { name: "Frozen bill" });
  await expect(bill).toContainText("1h 59m 0s");
  await expect(bill).toContainText("2h 3m 0s");
  await expect(button(page, "Confirm departure")).toHaveCount(0);
  await expect(button(page, "Simulate opening")).toHaveCount(0);
  await expect(button(page, "Recheck visit")).toHaveCount(0);
  await button(page, "Next vehicle").click();
  await expect(input(page, "Exit")).toHaveValue("");
  expect(version).toBe(9);
});

const queueRow = {
  id: "visit-14",
  lane: "entry-1",
  plate: "D141AA",
  state: "AWAITING_DEPARTURE",
  entry_source: "CORRECTED",
  exit_source: "MANUAL",
  entered_at: "2026-01-01T01:00:00Z",
  updated_at: "2026-01-01T02:05:00Z",
  amount_rupiah: 5000,
  settlement: "CASH",
  settled_at: "2026-01-01T02:01:00Z",
  issue: "exit_fault",
};

test("keyboard queue review preserves a lane draft across arrivals, refresh and history", async ({
  page,
}) => {
  let updated = false;
  await page.route("**/api/visits?*", (route) => {
    const params = new URL(route.request().url()).searchParams;
    const history = params.get("view") === "history";
    const completed = {
      ...queueRow,
      state: "COMPLETED",
      issue: null,
      departed_at: "2026-01-01T02:10:00Z",
    };
    return route.fulfill({
      json: {
        inside: updated ? 0 : 1,
        pending_entry: 0,
        has_more: false,
        items: history ? [completed] : updated ? [] : [queueRow],
      },
    });
  });
  await page.goto("/operations");
  await input(page).fill("D142AA");
  const queue = page.getByRole("region", { name: "Visit queue" });
  await expect(queue).toContainText("1 inside · 0 pending entry");
  await expect(queue).toContainText("Barrier fault");
  await expect(queue).toContainText("Entry · CORRECTED / Exit · MANUAL");
  await expect(queue).toContainText("Rp 5.000");
  await expect(queue).toContainText("Cash received");
  await page.getByRole("link", { name: "Visit queue" }).press("Enter");
  await page.keyboard.press("Tab");
  const view = page.getByRole("combobox", { name: "Visit view" });
  await expect(view).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(button(page, "Refresh queue")).toBeFocused();
  updated = true;
  await page.keyboard.press("Enter");
  await expect(queue).toContainText("No records");
  await expect(input(page)).toHaveValue("D142AA");
  await page.keyboard.press("Shift+Tab");
  await expect(view).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("option", { name: "Open visits" })).toBeFocused();
  await page.keyboard.press("End");
  await expect(
    page.getByRole("option", { name: "Parking history" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(queue).toContainText("Departure confirmed");
  await expect(queue).toContainText("Out · 1 Jan 2026, 09:10");
  await expect(input(page)).toHaveValue("D142AA");
  expect(await queue.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await page.reload();
  await expect(queue).toContainText("0 inside");
  await expect(queue).not.toContainText("D141AA");
});

test("queue discards private rows on service failure, session loss and staff change", async ({
  page,
}) => {
  let status = 200;
  const queue = page.getByRole("region", { name: "Visit queue" });
  await page.route("**/api/visits?*", (route) =>
    route.fulfill({
      status,
      json:
        status === 200
          ? { inside: 1, pending_entry: 0, has_more: false, items: [queueRow] }
          : { detail: "Session or service unavailable" },
    }),
  );
  await page.goto("/operations");
  await expect(queue).toContainText(queueRow.plate);
  status = 503;
  await button(page, "Refresh queue").click();
  await expect(queue).toContainText("Queue unavailable");
  await expect(queue).not.toContainText(queueRow.plate);
  status = 200;
  await button(page, "Refresh queue").click();
  await expect(queue).toContainText(queueRow.plate);
  status = 401;
  await button(page, "Refresh queue").click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText(queueRow.plate)).toHaveCount(0);
  const operator = {
    ...authSession,
    csrf_token: "operator-session",
    user: {
      ...authSession.user,
      id: "second",
      display_name: "Next operator",
      role: "operator",
    },
  };
  await page.route("**/api/auth/login", (route) =>
    route.fulfill({ json: operator }),
  );
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({ json: operator }),
  );
  await page.route("**/api/visits?*", (route) =>
    route.fulfill({
      json: { inside: 0, pending_entry: 0, has_more: false, items: [] },
    }),
  );
  await page.getByLabel("Email", { exact: true }).fill("operator@example.com");
  await page.getByLabel("Password", { exact: true }).fill("test password");
  await button(page, "Sign in").click();
  await expect(page).toHaveURL(/\/$/);
  if (await button(page, "Open navigation menu").isVisible())
    await button(page, "Open navigation menu").click();
  await page.getByRole("link", { name: "Parking operations" }).click();
  await expect(queue).toContainText("No records");
  await expect(page.getByText(queueRow.plate)).toHaveCount(0);
});

test("an unmatched exit can be corrected from evidence without issuing a payment or opening", async ({
  page,
}) => {
  const oldPlate = "B1497LK";
  const plate = "B1497LA";
  const original = {
    id: "old-read",
    direction: "exit",
    lane: "exit-1",
    plate: oldPlate,
    source: "MANUAL",
    reads: [],
    status: "VERIFIED",
  };
  const corrected = { ...original, id: "new-read", plate };
  let committed = false;
  await page.route("**/api/operations/*/review", (route) =>
    route.fulfill({
      json: {
        ...original,
        id: new URL(route.request().url()).pathname.split("/")[3],
      },
    }),
  );
  let id = "";
  await page.route("**/api/operations/*/exit", (route) => {
    const attempt = new URL(route.request().url()).pathname.split("/")[3];
    if (!committed) {
      id = attempt;
      return route.fulfill({ json: { action: "unmatched" } });
    }
    expect(attempt).toBe("new-read");
    expect(route.request().postDataJSON().plate).toBe(plate);
    return route.fulfill({ json: { action: "checkout" } });
  });
  await page.route("**/api/visits?*", (route) =>
    route.fulfill({
      json: {
        pending_entry: 0,
        inside: 1,
        has_more: false,
        items:
          id && !committed
            ? [
                {
                  ...original,
                  id,
                  scope: "attempt",
                  state: "VERIFIED",
                  issue: "unmatched_exit",
                },
              ]
            : [],
      },
    }),
  );
  await page.route("**/api/reviews/attempt/*", (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({
        json: {
          revision: "rev",
          evidence: "Plate read",
          evidence_id: id,
          attempt: original,
          actions: ["correct", "escalate"],
          history: [],
          state: "VERIFIED",
        },
      });
    expect(route.request().headers()["x-csrf-token"]).toBe(
      authSession.csrf_token,
    );
    expect(route.request().postDataJSON()).toEqual({
      revision: "rev",
      action: "correct",
      reason: "Checked on vehicle",
      verified: true,
      plate,
    });
    committed = true;
    return route.fulfill({
      json: {
        record: { outcome: "corrected", before: oldPlate, after: plate },
        corrected,
      },
    });
  });
  await page.goto("/operations");
  await page.getByRole("radio", { name: "Exit" }).click();
  await input(page, "Exit").fill(oldPlate);
  await button(page, "Verify plate").click();
  await button(page, "Find open visit").click();
  await page.getByRole("button", { name: /Review B1497LK/ }).press("Enter");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "Verify a corrected plate" }).check();
  await dialog.getByLabel("Physical plate").fill(plate);
  await dialog.getByLabel("Reason and evidence").fill("Checked on vehicle");
  await expect(button(page, "Save review")).toBeDisabled();
  await dialog.getByRole("checkbox").press("Space");
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await button(page, "Save review").click();
  await button(page, "Continue with " + plate).click();
  await expect(page.getByText(plate, { exact: true })).toBeVisible();
  await button(page, "Find open visit").click();
  await expect(page.getByText("Checkout review")).toBeVisible();
});

test("an operator sees a persisted admin hold and cannot replace the current lane draft", async ({
  page,
}) => {
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: { ...authSession, user: { ...authSession.user, role: "operator" } },
    }),
  );
  await page.route("**/api/visits?*", (route) =>
    route.fulfill({
      json: {
        inside: 1,
        pending_entry: 0,
        has_more: false,
        items: [{ ...queueRow, scope: "visit", issue: "escalated" }],
      },
    }),
  );
  await page.route("**/api/reviews/visit/*", (route) =>
    route.fulfill({
      json: {
        state: "AWAITING_DEPARTURE",
        revision: "rev",
        evidence_id: "timeout",
        evidence: "exit_timeout",
        actions: [],
        history: [
          {
            outcome: "escalated",
            reason: "Lane blocked",
            actor_name: "Ayu",
            recorded_at: queueRow.updated_at,
            before: "AWAITING_DEPARTURE",
            after: "ADMIN_HOLD",
            evidence_id: "timeout",
          },
        ],
      },
    }),
  );
  await page.goto("/operations");
  await input(page).fill("D155AA");
  await page.getByRole("button", { name: /Review D141AA/ }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText("Lane blocked");
  await expect(sheet).toContainText("On hold for admin review");
  await expect(sheet.getByRole("radio")).toHaveCount(0);
  await expect(button(page, "Verify in Exit")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(input(page)).toHaveValue("D155AA");
});

const savedPhoto = {
  direction: "entry",
  plate: "D141AA",
  source: "CORRECTED",
  frame: 2,
  reads: [read],
  captured_at: queueRow.entered_at,
  images: {
    media_type: "image/jpeg",
    vehicle_base64: anprResult.annotated_image_base64,
    crops_base64: [read.crop_image_base64],
  },
};

test("private review switches photos, shows storage failures and clears on session loss", async ({
  page,
}) => {
  await page.route("**/api/visits?*", (route) =>
    route.fulfill({
      json: {
        inside: 1,
        pending_entry: 0,
        items: [{ ...queueRow, scope: "visit" }],
        has_more: false,
      },
    }),
  );
  await page.route("**/api/reviews/visit/visit-14", (route) =>
    route.fulfill({
      json: {
        evidence: "exit_fault",
        evidence_id: "fault",
        photo_attempts: ["entry-id", "exit-id"],
        actions: [],
        history: [],
      },
    }),
  );
  let expired = false;
  await page.route("**/api/reviews/visit/visit-14/images/entry-id", (route) =>
    expired
      ? route.fulfill({ status: 401, json: { detail: "Session expired" } })
      : route.fulfill({ json: savedPhoto }),
  );
  await page.route("**/api/reviews/visit/visit-14/images/exit-id", (route) =>
    route.fulfill({
      json: {
        ...savedPhoto,
        direction: "exit",
        images: null,
        missing_reason: "Private image file is missing.",
      },
    }),
  );
  await page.goto("/operations");
  await page.getByRole("button", { name: /Review D141AA/ }).click();
  await expect(page.getByAltText("Entry vehicle")).toBeVisible();
  await expect(page.getByAltText("Entry plate crop 1")).toBeVisible();
  await expect(page.getByText("OCR B1497LK")).toBeVisible();
  await button(page, "Exit photo").click();
  await expect(page.getByText(/Private image file is missing/)).toBeVisible();
  await expect(page.locator("img")).toHaveCount(0);
  expired = true;
  await button(page, "Entry photo").click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator("img")).toHaveCount(0);
});

test("logout clears the entry photo and crop during exit verification", async ({
  page,
}) => {
  await page.route("**/api/operations/*/review", (route) =>
    route.fulfill({
      json: {
        id: "exit-id",
        plate: "D141AA",
        direction: "exit",
        source: "MANUAL",
        lane: "exit-1",
        reads: [],
        status: "VERIFIED",
      },
    }),
  );
  await page.route("**/api/operations/*/exit", (route) =>
    route.fulfill({
      json: {
        action: "checkout",
        visit: { ...queueRow, state: "ACTIVE" },
        entry_attempt: { id: "entry-id", source: "CORRECTED", reads: [[read]] },
      },
    }),
  );
  await page.route("**/api/reviews/visit/visit-14/images/entry-id", (route) =>
    route.fulfill({ json: savedPhoto }),
  );
  await page.route("**/api/auth/logout", (route) =>
    route.fulfill({ json: { detail: "Signed out." } }),
  );
  await page.goto("/operations");
  await page.getByRole("radio", { name: "Exit" }).click();
  await input(page, "Exit").fill("D141AA");
  await button(page, "Verify plate").click();
  await button(page, "Find open visit").click();
  await expect(page.getByAltText("Entry vehicle")).toBeVisible();
  await expect(page.getByAltText("Entry plate crop 1")).toBeVisible();
  if (await button(page, "Open navigation menu").isVisible())
    await button(page, "Open navigation menu").click();
  await button(page, "Sign out").click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator("img")).toHaveCount(0);
  await expect(page.getByText(/D141AA/)).toHaveCount(0);
});

test("only admins can change photo retention and stale changes stay unsaved", async ({
  page,
}) => {
  let config = { days: 30, version: 0 };
  await page.route("**/api/admin/evidence-retention", (route) => {
    if (route.request().method() === "PUT") {
      const body = route.request().postDataJSON();
      expect(route.request().headers()["x-csrf-token"]).toBe(
        authSession.csrf_token,
      );
      if (body.version !== config.version)
        return route.fulfill({
          status: 409,
          json: { detail: "Retention changed. Reopen settings." },
        });
      config = { days: body.days, version: config.version + 1 };
    }
    return route.fulfill({ json: config });
  });
  await page.goto("/operations");
  await button(page, "Photo retention").click();
  const input = page.getByRole("spinbutton", {
    name: "Keep photos for (days)",
  });
  await expect(input).toHaveValue("30");
  await input.fill("0");
  await button(page, "Save retention").click();
  expect(config.version).toBe(0);
  await input.fill("10");
  await input.press("Enter");
  await expect(
    page.getByText("Saved photo retention for 10 days."),
  ).toBeVisible();
  config = { days: 25, version: 2 };
  await input.fill("12");
  await button(page, "Save retention").click();
  await expect(page.getByRole("alert")).toContainText("Retention changed");
  await page.keyboard.press("Escape");
  await expect(input).toHaveCount(0);
  await button(page, "Photo retention").click();
  await expect(input).toHaveValue("25");
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: { ...authSession, user: { ...authSession.user, role: "operator" } },
    }),
  );
  await page.reload();
  await expect(button(page, "Refresh queue")).toBeVisible();
  await expect(button(page, "Photo retention")).toHaveCount(0);
});

test("expired images keep the original plate and review history", async ({
  page,
}) => {
  await page.route("**/api/visits?*", (route) =>
    route.fulfill({
      json: {
        inside: 0,
        pending_entry: 0,
        items: [
          { ...queueRow, scope: "visit", state: "COMPLETED", issue: null },
        ],
        has_more: false,
      },
    }),
  );
  await page.route("**/api/reviews/visit/visit-14", (route) =>
    route.fulfill({
      json: {
        state: "COMPLETED",
        evidence_id: "done",
        evidence: "confirm_departure",
        attempt: {
          lane: "entry-1",
          source: "CORRECTED",
          plate: "D141AA",
          reads: [[read]],
        },
        photo_attempts: ["entry-id"],
        actions: [],
        history: [
          {
            actor_name: "Admin",
            outcome: "released",
            recorded_at: queueRow.updated_at,
            before: "ADMIN_HOLD",
            after: "COMPLETED",
            reason: "Dispute resolved",
            evidence_id: "done",
          },
        ],
      },
    }),
  );
  await page.route("**/api/reviews/visit/visit-14/images/entry-id", (route) =>
    route.fulfill({
      json: {
        ...savedPhoto,
        status: "EXPIRED",
        expired_at: queueRow.updated_at,
        images: null,
      },
    }),
  );
  await page.goto("/operations");
  await page.getByRole("button", { name: /Review D141AA/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Photo expired");
  await expect(dialog).toContainText("OCR B1497LK");
  await expect(dialog).toContainText("Dispute resolved");
  await expect(dialog.locator("img")).toHaveCount(0);
});
