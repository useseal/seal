import { describe, expect, it } from "vitest";

import {
  hasNestedQuantifier,
  REGEX_INPUT_MAX,
  REGEX_PATTERN_MAX,
  safeRegexTest,
} from "./policy.regex.js";

describe("safeRegexTest", () => {
  it("matches and rejects normally", () => {
    expect(safeRegexTest("^US[DA]$", "USD")).toBe(true);
    expect(safeRegexTest("^EUR$", "USD")).toBe(false);
  });

  it("returns false for an invalid pattern instead of throwing", () => {
    expect(safeRegexTest("(", "anything")).toBe(false);
    expect(safeRegexTest("a{2,1}", "aa")).toBe(false);
  });

  it("rejects over-length patterns and inputs", () => {
    expect(safeRegexTest("a".repeat(REGEX_PATTERN_MAX + 1), "a")).toBe(false);
    expect(safeRegexTest("a", "a".repeat(REGEX_INPUT_MAX + 1))).toBe(false);
  });

  it("does not hang on a huge input (length cap short-circuits)", () => {
    const start = performance.now();
    // A catastrophic pattern against a huge input: the cap rejects it before matching.
    const result = safeRegexTest("(a+)+$", "a".repeat(1_000_000) + "!");
    expect(result).toBe(false);
    expect(performance.now() - start).toBeLessThan(50);
  });

  it("evaluates a realistic pattern well under the time budget", () => {
    const start = performance.now();
    for (let i = 0; i < 1000; i++) safeRegexTest("^refund\\.[a-z]+$", "refund.create");
    expect(performance.now() - start).toBeLessThan(150);
  });

  it("rejects nested-quantifier patterns within the length cap (ReDoS)", () => {
    const start = performance.now();
    // Under the length cap, so only the star-height guard can stop it.
    expect(safeRegexTest("(a+)+$", "a".repeat(5_000) + "!")).toBe(false);
    expect(performance.now() - start).toBeLessThan(50);
  });
});

describe("hasNestedQuantifier", () => {
  it("flags star height > 1", () => {
    for (const p of ["(a+)+", "(a*)*", "(a+)*", "((ab)+)+", "(a{2,})+", "(\\d+)+$"]) {
      expect(hasNestedQuantifier(p), p).toBe(true);
    }
  });

  it("allows safe patterns (star height <= 1)", () => {
    for (const p of ["^US[DA]$", "a+", "(ab)+", "a*b*c*", "[a-z]+@[a-z]+", "(a|b)+", "a{2,4}"]) {
      expect(hasNestedQuantifier(p), p).toBe(false);
    }
  });

  it("does not treat quantifiers inside character classes as structure", () => {
    expect(hasNestedQuantifier("[+*]+")).toBe(false);
  });
});
