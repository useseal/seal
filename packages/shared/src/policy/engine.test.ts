import { describe, expect, it } from "vitest";

import type {
  PolicyApprovers,
  PolicyDefinition,
  PolicyInput,
  PolicyRule,
} from "../schemas/policy.js";

import { evaluate, FAIL_CLOSED_VERDICT } from "./engine.js";

const approvers: PolicyApprovers = {
  channel: "slack",
  users: [],
  teams: [],
  escalation: [],
  timeoutSeconds: 3600,
  onTimeout: "deny",
};

function policy(rules: PolicyRule[], match: PolicyDefinition["match"] = {}): PolicyDefinition {
  return { match, rules, approvers };
}

const input: PolicyInput = {
  action: "refund.create",
  agent: "billing-agent",
  payload: { amount: 100, currency: "USD" },
};

describe("evaluate", () => {
  it("returns the first matching rule's verdict", () => {
    const p = policy([
      { when: [{ field: "payload.amount", op: "lt", value: 50 }], then: "allow" },
      { when: [{ field: "payload.amount", op: "lt", value: 500 }], then: "require_approval" },
      { when: [], then: "deny" },
    ]);
    const result = evaluate(p, input);
    expect(result.verdict).toBe("require_approval");
    expect(result.matchedRuleIndex).toBe(1);
    expect(result.applied).toBe(true);
  });

  it("auto-approves only when an explicit allow rule fires", () => {
    const p = policy([
      { when: [{ field: "payload.amount", op: "lt", value: 200 }], then: "allow" },
    ]);
    expect(evaluate(p, input).verdict).toBe("allow");
  });

  it("an empty `when` always matches (catch-all rule)", () => {
    const p = policy([{ when: [], then: "deny" }]);
    const result = evaluate(p, input);
    expect(result.verdict).toBe("deny");
    expect(result.matchedRuleIndex).toBe(0);
  });

  it("fails closed (require_approval, never allow) when no rule matches", () => {
    const p = policy([
      { when: [{ field: "payload.amount", op: "gt", value: 1000 }], then: "allow" },
    ]);
    const result = evaluate(p, input);
    expect(result.verdict).toBe(FAIL_CLOSED_VERDICT);
    expect(result.verdict).not.toBe("allow");
    expect(result.matchedRuleIndex).toBe(-1);
    expect(result.applied).toBe(true);
  });

  it("fails closed and marks applied=false when the policy match does not apply", () => {
    const p = policy([{ when: [], then: "allow" }], { action: "charge.*" });
    const result = evaluate(p, input);
    expect(result.verdict).toBe(FAIL_CLOSED_VERDICT);
    expect(result.applied).toBe(false);
    expect(result.trace).toHaveLength(0);
  });

  it("records a trace of every rule evaluated up to the match", () => {
    const p = policy([
      { when: [{ field: "payload.currency", op: "eq", value: "EUR" }], then: "allow" },
      { when: [{ field: "payload.currency", op: "eq", value: "USD" }], then: "deny" },
    ]);
    const result = evaluate(p, input);
    expect(result.trace).toHaveLength(2);
    expect(result.trace[0]).toMatchObject({ ruleIndex: 0, matched: false });
    expect(result.trace[1]).toMatchObject({ ruleIndex: 1, matched: true });
    expect(result.trace[1]!.conditions[0]).toMatchObject({
      field: "payload.currency",
      passed: true,
    });
  });

  it("is pure: same input → same output, input not mutated", () => {
    const p = policy([{ when: [{ field: "payload.amount", op: "gt", value: 50 }], then: "deny" }]);
    const frozenInput: PolicyInput = {
      action: "refund.create",
      agent: "billing-agent",
      payload: { amount: 100, currency: "USD" },
    };
    Object.freeze(frozenInput);
    Object.freeze(frozenInput.payload);
    const a = evaluate(p, frozenInput);
    const b = evaluate(p, frozenInput);
    expect(a).toEqual(b);
    expect(frozenInput.payload).toEqual({ amount: 100, currency: "USD" });
  });

  it("evaluates far under the 150 ms p99 budget", () => {
    const p = policy([
      { when: [{ field: "payload.currency", op: "regex", value: "^US[DA]$" }], then: "allow" },
      { when: [{ field: "payload.amount", op: "gt", value: 1000 }], then: "deny" },
      { when: [], then: "require_approval" },
    ]);
    const start = performance.now();
    for (let i = 0; i < 10_000; i++) evaluate(p, input);
    const perEval = (performance.now() - start) / 10_000;
    expect(perEval).toBeLessThan(150);
  });
});
