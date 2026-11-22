import { describe, expect, it, vi } from "vitest";

// Force the engine to throw so the route's 500 path runs.
vi.mock("../src/lib/uhi/dispatch", () => ({
  dispatch: () => {
    throw new Error("secret internal detail at /srv/app/gateway.ts:42");
  },
}));

import { POST } from "../src/app/api/uhi/[action]/route";

describe("API route 500 path", () => {
  it("logs with a request id and returns CORE-ERROR/INTERNAL without the error text", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await POST(
      new Request("http://localhost/api/uhi/flags", { method: "POST", body: JSON.stringify({ now: "2026-11-22T06:00:00.000Z" }) }),
      { params: Promise.resolve({ action: "flags" }) },
    );
    expect(r.status).toBe(500);
    const t = await r.text();
    expect(t).not.toContain("secret");
    expect(t).not.toContain("gateway.ts");
    const j = JSON.parse(t);
    expect(j.error).toMatchObject({ type: "CORE-ERROR", code: "INTERNAL" });
    expect(j.error.requestId).toMatch(/^req-/);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(String(spy.mock.calls[0][0])).toContain(j.error.requestId);
    spy.mockRestore();
  });
});
