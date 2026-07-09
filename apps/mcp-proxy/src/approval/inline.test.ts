import { describe, expect, it } from "vitest";

import { DEFAULT_INLINE_TIMEOUT_MS, elicitAction, elicitTimeoutMs, isElicitId } from "./inline.js";

describe("elicitTimeoutMs", () => {
  it("falls back to the default cap when there is no expiry", () => {
    expect(elicitTimeoutMs(null)).toBe(DEFAULT_INLINE_TIMEOUT_MS);
  });

  it("returns 0 (deny now) for an already-expired approval", () => {
    expect(elicitTimeoutMs(new Date(Date.now() - 1000).toISOString())).toBe(0);
  });

  it("caps a far-future expiry to the default", () => {
    const far = new Date(Date.now() + 60 * 60_000).toISOString();
    expect(elicitTimeoutMs(far)).toBe(DEFAULT_INLINE_TIMEOUT_MS);
  });

  it("uses the remaining time when it is within the cap", () => {
    const soon = new Date(Date.now() + 10_000).toISOString();
    const ms = elicitTimeoutMs(soon);
    expect(ms).toBeGreaterThan(0);
    expect(ms).toBeLessThanOrEqual(10_000);
  });
});

describe("elicitAction", () => {
  it("maps accept/decline through and everything else to cancel (fail-closed)", () => {
    expect(elicitAction({ jsonrpc: "2.0", id: 1, result: { action: "accept" } })).toBe("accept");
    expect(elicitAction({ jsonrpc: "2.0", id: 1, result: { action: "decline" } })).toBe("decline");
    expect(elicitAction({ jsonrpc: "2.0", id: 1, result: { action: "??" } })).toBe("cancel");
    expect(elicitAction({ jsonrpc: "2.0", id: 1, error: { code: 1, message: "x" } })).toBe(
      "cancel",
    );
  });
});

describe("isElicitId", () => {
  it("matches only the sentinel elicitation namespace", () => {
    expect(isElicitId("sentinel-elicit-abc")).toBe(true);
    expect(isElicitId("other")).toBe(false);
    expect(isElicitId(42)).toBe(false);
  });
});
