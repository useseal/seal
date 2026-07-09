import { describe, expect, it } from "vitest";

import { canonicalize } from "./canonicalize.js";

describe("canonicalize", () => {
  it("is deterministic regardless of key insertion order", () => {
    const a = { b: 1, a: 2, c: { z: 1, y: 2 } };
    const b = { c: { y: 2, z: 1 }, a: 2, b: 1 };
    expect(canonicalize(a)).toBe(canonicalize(b));
    expect(canonicalize(a)).toBe('{"a":2,"b":1,"c":{"y":2,"z":1}}');
  });

  it("preserves array order (semantically significant)", () => {
    expect(canonicalize([3, 1, 2])).toBe("[3,1,2]");
  });

  it("drops undefined object keys, nulls undefined array slots", () => {
    expect(canonicalize({ a: undefined, b: 1 })).toBe('{"b":1}');
    expect(canonicalize([1, undefined, 2])).toBe("[1,null,2]");
  });

  it("handles nested primitives and null", () => {
    expect(canonicalize({ s: "x", n: 1, t: true, z: null })).toBe(
      '{"n":1,"s":"x","t":true,"z":null}',
    );
  });

  it("serializes Date via toJSON", () => {
    const d = new Date("2026-07-03T00:00:00.000Z");
    expect(canonicalize({ at: d })).toBe('{"at":"2026-07-03T00:00:00.000Z"}');
  });

  it("rejects non-finite numbers", () => {
    expect(() => canonicalize(Number.NaN)).toThrow();
    expect(() => canonicalize(Number.POSITIVE_INFINITY)).toThrow();
  });

  it("rejects bigint", () => {
    expect(() => canonicalize(10n)).toThrow();
  });

  it("rejects excessively deep nesting instead of overflowing the stack", () => {
    let deep: unknown = 1;
    for (let i = 0; i < 500; i += 1) deep = { a: deep };
    expect(() => canonicalize(deep)).toThrow(/too deep/);
  });
});
