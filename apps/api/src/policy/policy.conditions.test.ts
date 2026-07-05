import type { ConditionOp, PolicyInput } from "@sentinel/shared";
import { describe, expect, it } from "vitest";

import { evaluateCondition, getByPath } from "./policy.conditions.js";

const input: PolicyInput = {
  action: "refund.create",
  agent: "billing-agent",
  payload: {
    amount: 100,
    currency: "USD",
    tags: ["urgent", "vip"],
    note: "please refund the customer",
    nested: { level: 2 },
    zero: 0,
  },
  context: { reason: "duplicate charge" },
};

describe("getByPath", () => {
  it("resolves nested dot-paths", () => {
    expect(getByPath(input, "payload.amount")).toBe(100);
    expect(getByPath(input, "payload.nested.level")).toBe(2);
    expect(getByPath(input, "action")).toBe("refund.create");
  });

  it("indexes into arrays by numeric segment", () => {
    expect(getByPath(input, "payload.tags.0")).toBe("urgent");
  });

  it("returns undefined for missing or non-object traversal", () => {
    expect(getByPath(input, "payload.missing")).toBeUndefined();
    expect(getByPath(input, "payload.amount.nope")).toBeUndefined();
    expect(getByPath(input, "does.not.exist")).toBeUndefined();
  });
});

/** [op, field, value, expected] table covering true/false/edge/missing/type-mismatch. */
const cases: Array<[ConditionOp, string, unknown, boolean]> = [
  // eq
  ["eq", "payload.amount", 100, true],
  ["eq", "payload.amount", 101, false],
  ["eq", "payload.currency", "USD", true],
  ["eq", "payload.tags", ["urgent", "vip"], true], // deep equality
  ["eq", "payload.tags", ["vip", "urgent"], false], // order matters for arrays
  ["eq", "payload.missing", "x", false], // missing field
  // neq
  ["neq", "payload.currency", "EUR", true],
  ["neq", "payload.currency", "USD", false],
  ["neq", "payload.missing", "x", false], // missing field is always false
  // gt / lt
  ["gt", "payload.amount", 50, true],
  ["gt", "payload.amount", 100, false],
  ["gt", "payload.amount", "50", false], // string value → no coercion → false
  ["gt", "payload.currency", 5, false], // non-number field → false
  ["gt", "payload.zero", -1, true],
  ["lt", "payload.amount", 200, true],
  ["lt", "payload.amount", 100, false],
  ["lt", "payload.missing", 5, false],
  // contains
  ["contains", "payload.note", "refund", true],
  ["contains", "payload.note", "chargeback", false],
  ["contains", "payload.tags", "vip", true], // array membership
  ["contains", "payload.tags", "missing", false],
  ["contains", "payload.amount", "1", false], // number field → false
  // regex
  ["regex", "payload.currency", "^US[DA]$", true],
  ["regex", "payload.currency", "^EUR$", false],
  ["regex", "payload.currency", "(", false], // invalid pattern → false
  ["regex", "payload.amount", "100", false], // non-string field → false
];

describe("evaluateCondition op table", () => {
  it.each(cases)("%s %s %j → %s", (op, field, value, expected) => {
    expect(evaluateCondition(input, { field, op, value: value as never })).toBe(expected);
  });

  it("never throws on adversarial/missing input", () => {
    expect(() => evaluateCondition(input, { field: "a.b.c.d", op: "gt", value: 1 })).not.toThrow();
  });
});
