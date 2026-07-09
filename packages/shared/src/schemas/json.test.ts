import { describe, expect, it } from "vitest";

import { assertBoundedJson, JSON_MAX_DEPTH, JSON_MAX_NODES } from "./json.js";

describe("assertBoundedJson", () => {
  it("accepts shallow, small values", () => {
    expect(() => assertBoundedJson({ a: 1, b: [1, 2, { c: "x" }] })).not.toThrow();
    expect(() => assertBoundedJson(null)).not.toThrow();
    expect(() => assertBoundedJson("plain")).not.toThrow();
  });

  it("rejects nesting deeper than the limit without recursing itself", () => {
    let deep: unknown = 1;
    for (let i = 0; i < JSON_MAX_DEPTH + 5; i += 1) deep = { a: deep };
    expect(() => assertBoundedJson(deep)).toThrow(/too deep/);
  });

  it("rejects values with too many nodes", () => {
    const big = Array.from({ length: JSON_MAX_NODES + 1 }, (_, i) => i);
    expect(() => assertBoundedJson(big)).toThrow(/too large/);
  });

  it("does not overflow on a pathologically deep object", () => {
    let deep: unknown = 1;
    for (let i = 0; i < 100_000; i += 1) deep = { a: deep };
    expect(() => assertBoundedJson(deep)).toThrow(/too deep/);
  });
});
