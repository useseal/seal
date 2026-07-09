import { describe, expect, it } from "vitest";

import { ASK_ACTION, AskInput, isAskAction } from "./approval.js";

describe("isAskAction", () => {
  it("recognizes only the reserved ask action", () => {
    expect(isAskAction(ASK_ACTION)).toBe(true);
    expect(isAskAction("payments.transfer")).toBe(false);
    expect(isAskAction("sentinel.ask.other")).toBe(false);
  });
});

describe("AskInput", () => {
  it("requires a non-empty question and a policy key", () => {
    expect(AskInput.safeParse({ question: "Why?", policyKey: "asks" }).success).toBe(true);
    expect(AskInput.safeParse({ question: "", policyKey: "asks" }).success).toBe(false);
    expect(AskInput.safeParse({ question: "Why?" }).success).toBe(false);
  });

  it("rejects a question over the length bound", () => {
    expect(AskInput.safeParse({ question: "x".repeat(2001), policyKey: "asks" }).success).toBe(
      false,
    );
  });
});
