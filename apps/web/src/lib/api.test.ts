import { afterEach, expect, it, vi } from "vitest";
import { request } from "./api";

afterEach(() => vi.unstubAllGlobals());

it("explains FastAPI field validation without displaying the rejected input", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      Response.json(
        {
          detail: [
            {
              loc: ["body", "customer_name"],
              msg: "Too long",
              input: "private customer data",
            },
          ],
        },
        { status: 422 },
      ),
    ),
  );
  await expect(request("/api/vehicles")).rejects.toMatchObject({
    status: 422,
    message: "customer name: Too long",
  });
});
