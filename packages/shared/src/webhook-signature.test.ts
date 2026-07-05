import { describe, expect, it } from "vitest";

import { signPayload, verifySignature, WEBHOOK_SIGNATURE_VERSION } from "./webhook-signature.js";

const SECRET = "whsec_test";
const BODY = '{"id":"e1","type":"approval.approved"}';
const TS = "1783000000";
const NOW_MS = 1783000000 * 1000;

describe("signPayload", () => {
  it("produces a versioned hex hmac and is deterministic", () => {
    const sig = signPayload(SECRET, TS, BODY);
    expect(sig).toMatch(new RegExp(`^${WEBHOOK_SIGNATURE_VERSION}=[0-9a-f]{64}$`));
    expect(signPayload(SECRET, TS, BODY)).toBe(sig);
  });

  it("changes with the timestamp so the timestamp is covered", () => {
    expect(signPayload(SECRET, TS, BODY)).not.toBe(signPayload(SECRET, "1783000001", BODY));
  });
});

describe("verifySignature", () => {
  it("accepts a fresh, correct signature", () => {
    const sig = signPayload(SECRET, TS, BODY);
    expect(verifySignature(SECRET, TS, BODY, sig, { nowMs: NOW_MS })).toBe(true);
  });

  it("rejects a tampered body", () => {
    const sig = signPayload(SECRET, TS, BODY);
    expect(verifySignature(SECRET, TS, BODY + "x", sig, { nowMs: NOW_MS })).toBe(false);
  });

  it("rejects a wrong secret", () => {
    const sig = signPayload(SECRET, TS, BODY);
    expect(verifySignature("other", TS, BODY, sig, { nowMs: NOW_MS })).toBe(false);
  });

  it("rejects a stale timestamp beyond tolerance (replay)", () => {
    const sig = signPayload(SECRET, TS, BODY);
    const laterMs = NOW_MS + 3600 * 1000;
    expect(verifySignature(SECRET, TS, BODY, sig, { nowMs: laterMs })).toBe(false);
    expect(verifySignature(SECRET, TS, BODY, sig, { nowMs: laterMs, toleranceSeconds: 7200 })).toBe(
      true,
    );
  });

  it("rejects a non-numeric timestamp and a malformed signature", () => {
    expect(
      verifySignature(SECRET, "abc", BODY, signPayload(SECRET, "abc", BODY), { nowMs: NOW_MS }),
    ).toBe(false);
    expect(verifySignature(SECRET, TS, BODY, "v1=deadbeef", { nowMs: NOW_MS })).toBe(false);
  });
});
