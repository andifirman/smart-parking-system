// Browser half of mvp_browser.py. Only the webcam is replaced, never the API.
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";

const [, , origin, phase] = process.argv;
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL,
});
const button = (p, name) => p.getByRole("button", { name, exact: true });
const click = (p, name) => button(p, name).click();
const visible = (p, text) =>
  expect(p.getByText(text, { exact: true })).toBeVisible();
const external = new Set();

async function terminal(user) {
  const page = await browser.newPage({
    baseURL: origin,
    serviceWorkers: "block",
  });
  page.setDefaultTimeout(15000);
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    external.add(url.origin);
    return route.abort();
  });
  await expect
    .poll(
      async () =>
        page.request
          .get("/health/live")
          .then((r) => r.ok())
          .catch(() => false),
      { timeout: 20000 },
    )
    .toBe(true);
  await page.goto("/operations");
  await page.getByLabel("Email", { exact: true }).fill(user + "@example.com");
  await page
    .getByLabel("Password", { exact: true })
    .fill(process.env.MVP_TEST_PASSWORD);
  await click(page, "Sign in");
  await page.waitForURL(origin + "/");
  await page.goto("/operations");
  await expect(page.locator(".model-status")).toHaveText(
    phase === "outage" ? "Recognition unavailable" : "Models ready",
    { timeout: 60000 },
  );
  return page;
}

async function camera(page, plate, exit = false) {
  if (exit)
    await page.getByRole("radio", { name: "Exit", exact: true }).click();
  await page.evaluate(
    ({ plate, exit }) => {
      const canvas = document.createElement("canvas");
      canvas.width = 960;
      canvas.height = 540;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#797d7d";
      ctx.fillRect(0, 0, 960, 540);
      ctx.fillStyle = exit ? "#544732" : "#293948";
      ctx.fillRect(105, 50, 750, 402);
      ctx.fillStyle = "#111";
      ctx.fillRect(148, 59, 664, 157);
      ctx.fillRect(102, 214, 756, 43);
      ctx.fillRect(160, 430, 106, 75);
      ctx.fillRect(701, 430, 106, 75);
      ctx.fillStyle = "#df312a";
      ctx.fillRect(120, 219, 165, 32);
      ctx.fillRect(670, 219, 165, 32);
      ctx.fillStyle = "#0a0a0a";
      ctx.strokeStyle = "white";
      ctx.lineWidth = 3;
      ctx.fillRect(312, 279, 336, 106);
      ctx.strokeRect(315, 282, 330, 100);
      ctx.textAlign = "center";
      ctx.fillStyle = "white";
      ctx.font = "bold 58px Arial";
      ctx.fillText(plate, 480, 342);
      ctx.font = "bold 20px Arial";
      ctx.fillText("11 • 28", 480, 372);
      navigator.mediaDevices.getUserMedia = async () => {
        const stream = canvas.captureStream(10);
        const timer = setInterval(
          () =>
            stream.active ? ctx.fillRect(0, 0, 1, 1) : clearInterval(timer),
          100,
        );
        return stream;
      };
    },
    { plate, exit },
  );
  await click(page, "Start camera");
  await click(page, "Arm sensor");
  await click(page, "Simulate vehicle");
  await expect(page.locator(".recognition-panel .plate-number")).toHaveText(
    plate.replaceAll(" ", ""),
    { timeout: 20000 },
  );
  await visible(page, "ANPR · Automatic read");
  await click(page, "Stop camera");
}

async function checkout(page, plate) {
  await camera(page, plate);
  await click(page, "Authorize entry");
  await click(page, "Vehicle crossed");
  await visible(page, "Visit active");
  await click(page, "Next vehicle");
  await camera(page, plate, true);
  await click(page, "Find open visit");
  await expect(page.getByAltText("Entry plate crop 1")).toBeVisible();
  await click(page, "Confirm checkout");
}

async function depart(page, retry = false) {
  const open = retry ? "Retry opening" : "Simulate opening";
  await expect(button(page, open)).toBeDisabled();
  await page.getByRole("radio", { name: /same vehicle is waiting/ }).check();
  await click(page, open);
  await page.getByRole("radio", { name: /crossed the exit/ }).check();
  await click(page, "Confirm departure");
  await visible(page, "Visit completed");
}

async function pay(page) {
  await page.getByRole("checkbox", { name: /I received the full/ }).click();
  await click(page, "Confirm cash received");
  await visible(page, "Settlement recorded");
}

try {
  const page = await terminal("operator");
  if (phase === "regular") {
    await checkout(page, "D 171 AA");
    const other = await terminal("admin");
    await other.getByRole("radio", { name: "Exit", exact: true }).click();
    await other.getByLabel("Exit plate", { exact: true }).fill("d 171-aa");
    await click(other, "Verify plate");
    await click(other, "Find open visit");
    const pages = [page, other];
    await Promise.all(
      pages.map((p) =>
        expect(button(p, "Start cash collection")).toBeEnabled(),
      ),
    );
    const results = await Promise.all(
      pages.map(async (p) => {
        const res = p.waitForResponse((r) =>
          r.url().endsWith("/checkout/reserve"),
        );
        await click(p, "Start cash collection");
        return (await res).status();
      }),
    );
    console.log("Concurrent reservations", results);
    assert.deepEqual([...results].sort(), [200, 409]);
    const winner = pages[results.indexOf(200)];
    await pay(winner);
    await click(winner, "Simulate timeout");
    await visible(winner, "Departure timed out");
    await expect(button(winner, "Retry opening")).toBeDisabled();
  } else if (phase === "restart") {
    await expect(page.locator("#visit-queue")).toContainText(
      "Departure timed out",
    );
    await expect(button(page, "Simulate opening")).toHaveCount(0);
    await camera(page, "D 171 AA", true);
    await click(page, "Find open visit");
    await visible(page, "Departure timed out");
    await expect(button(page, "Start cash collection")).toHaveCount(0);
    await depart(page, true);
    await page.reload();
    await checkout(page, "D 161 AA");
    await visible(page, "Settlement recorded");
    await expect(button(page, "Start cash collection")).toHaveCount(0);
    await depart(page);
  } else if (phase === "discount") {
    await checkout(page, "D 161 AA");
    await click(page, "Start cash collection");
    await pay(page);
    await depart(page);
  } else {
    assert.equal(phase, "outage");
    await page.getByLabel("Entry plate", { exact: true }).fill("D189AA");
    await click(page, "Verify plate");
    await click(page, "Authorize entry");
    await click(page, "Vehicle reversed");
    await visible(page, "Entry cancelled");
  }
  assert.deepEqual([...external], []);
  console.log(phase, "passed on", browser.version());
} finally {
  await browser.close();
}
