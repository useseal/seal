import { describe, expect, it } from "vitest";

import { ApprovalRequestInput } from "./approval.js";
import { APPROVAL_TRANSITIONS, ApprovalStatus } from "./enums.js";
import { PolicyDefinition } from "./policy.js";
import { WebhookEvent } from "./webhook.js";

describe("ApprovalRequestInput", () => {
  it("accepts a valid request", () => {
    const parsed = ApprovalRequestInput.parse({
      action: "wire.transfer",
      payload: { amount: 5000, to: "acct_123" },
      context: { reasoning: "vendor invoice" },
      policyKey: "payments.high_value",
    });
    expect(parsed.action).toBe("wire.transfer");
  });

  it("rejects empty action and missing policyKey", () => {
    expect(() => ApprovalRequestInput.parse({ action: "", payload: {}, policyKey: "x" })).toThrow();
    expect(() => ApprovalRequestInput.parse({ action: "a", payload: {} })).toThrow();
  });
});

describe("PolicyDefinition", () => {
  it("parses a rule set with conditions and approvers", () => {
    const def = PolicyDefinition.parse({
      match: { action: "wire.transfer" },
      rules: [
        { when: [{ field: "payload.amount", op: "gt", value: 1000 }], then: "require_approval" },
        { when: [], then: "allow" },
      ],
      approvers: { channel: "slack", timeoutSeconds: 900 },
    });
    expect(def.rules).toHaveLength(2);
    expect(def.approvers.onTimeout).toBe("deny");
  });

  it("rejects an unknown condition op", () => {
    expect(() =>
      PolicyDefinition.parse({
        match: {},
        rules: [{ when: [{ field: "x", op: "startsWith", value: 1 }], then: "deny" }],
        approvers: { channel: "email", timeoutSeconds: 60 },
      }),
    ).toThrow();
  });
});

describe("WebhookEvent", () => {
  it("rejects an invalid event type", () => {
    expect(() =>
      WebhookEvent.parse({
        id: crypto.randomUUID(),
        type: "approval.unknown",
        createdAt: new Date().toISOString(),
        data: {
          approvalId: crypto.randomUUID(),
          status: "approved",
          verdict: "approved",
          action: "x",
          payload: {},
          feedback: null,
        },
      }),
    ).toThrow();
  });
});

describe("APPROVAL_TRANSITIONS", () => {
  it("only allows terminal transitions from pending", () => {
    expect(APPROVAL_TRANSITIONS.pending).toEqual(["approved", "rejected", "expired", "escalated"]);
    expect(APPROVAL_TRANSITIONS.approved).toEqual([]);
    for (const s of ApprovalStatus.options) expect(APPROVAL_TRANSITIONS[s]).toBeDefined();
  });
});
