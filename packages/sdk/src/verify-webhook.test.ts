import { signPayload, WEBHOOK_SIGNATURE_HEADER, WEBHOOK_TIMESTAMP_HEADER } from "@sentinel/shared";
import { describe, expect, it } from "vitest";

import { WebhookVerificationError } from "./errors.js";
import { verifyWebhook } from "./verify-webhook.js";

const SECRET = "whsec_test";

function event() {
  return {
    id: "11111111-1111-1111-1111-111111111111",
    type: "approval.rejected" as const,
    createdAt: new Date().toISOString(),
    data: {
      approvalId: "22222222-2222-2222-2222-222222222222",
      status: "rejected" as const,
      verdict: "rejected" as const,
      action: "refund",
      payload: { amount: 5 },
      feedback: "not allowed",
    },
  };
}

function signed(body: string, tsSeconds = Math.floor(Date.now() / 1000)) {
  const ts = String(tsSeconds);
  return {
    [WEBHOOK_SIGNATURE_HEADER]: signPayload(SECRET, ts, body),
    [WEBHOOK_TIMESTAMP_HEADER]: ts,
  };
}

describe("verifyWebhook", () => {
  it("accepts a genuine payload and returns the typed event", () => {
    const body = JSON.stringify(event());
    const parsed = verifyWebhook(body, signed(body), SECRET);
    expect(parsed.type).toBe("approval.rejected");
    expect(parsed.data.feedback).toBe("not allowed");
  });

  it("reads headers from a Headers instance", () => {
    const body = JSON.stringify(event());
    const headers = new Headers(signed(body));
    expect(verifyWebhook(body, headers, SECRET).data.action).toBe("refund");
  });

  it("rejects a tampered body", () => {
    const body = JSON.stringify(event());
    const headers = signed(body);
    const tampered = body.replace("refund", "wire-transfer");
    expect(() => verifyWebhook(tampered, headers, SECRET)).toThrow(WebhookVerificationError);
  });

  it("rejects the wrong secret", () => {
    const body = JSON.stringify(event());
    expect(() => verifyWebhook(body, signed(body), "whsec_other")).toThrow(
      WebhookVerificationError,
    );
  });

  it("rejects a stale timestamp", () => {
    const body = JSON.stringify(event());
    const old = Math.floor(Date.now() / 1000) - 4000;
    expect(() => verifyWebhook(body, signed(body, old), SECRET)).toThrow(WebhookVerificationError);
  });

  it("rejects missing headers", () => {
    const body = JSON.stringify(event());
    expect(() => verifyWebhook(body, {}, SECRET)).toThrow(WebhookVerificationError);
  });

  it("rejects a malformed event shape", () => {
    const body = JSON.stringify({ id: "not-a-uuid", type: "nope" });
    expect(() => verifyWebhook(body, signed(body), SECRET)).toThrow(WebhookVerificationError);
  });
});
