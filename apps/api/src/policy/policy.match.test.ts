import type { PolicyInput } from "@sentinel/shared";
import { describe, expect, it } from "vitest";

import { globMatch, matchPolicy } from "./policy.match.js";

const input: PolicyInput = {
  action: "refund.create",
  agent: "billing-agent",
  payload: {},
};

describe("globMatch", () => {
  it("matches exactly when there is no wildcard", () => {
    expect(globMatch("refund.create", "refund.create")).toBe(true);
    expect(globMatch("refund.create", "refund.delete")).toBe(false);
  });

  it("supports the * wildcard", () => {
    expect(globMatch("refund.*", "refund.create")).toBe(true);
    expect(globMatch("refund.*", "refund.delete")).toBe(true);
    expect(globMatch("refund.*", "charge.create")).toBe(false);
    expect(globMatch("*", "anything")).toBe(true);
    expect(globMatch("*.create", "refund.create")).toBe(true);
  });

  it("treats dots as literals, not regex metachars", () => {
    // "refund.create" must not match "refundXcreate" (the dot is literal).
    expect(globMatch("refund.create", "refundXcreate")).toBe(false);
  });
});

describe("matchPolicy", () => {
  it("matches when action and agent both apply", () => {
    expect(matchPolicy({ action: "refund.*", agent: "billing-agent" }, input)).toBe(true);
  });

  it("fails when the agent differs", () => {
    expect(matchPolicy({ agent: "other-agent" }, input)).toBe(false);
  });

  it("fails when the action glob does not match", () => {
    expect(matchPolicy({ action: "charge.*" }, input)).toBe(false);
  });

  it("matches anything when match fields are absent", () => {
    expect(matchPolicy({}, input)).toBe(true);
  });

  it("fails an agent-scoped policy when the input has no agent", () => {
    expect(matchPolicy({ agent: "billing-agent" }, { action: "x", payload: {} })).toBe(false);
  });
});
