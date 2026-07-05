import type { JsonObject } from "@sentinel/shared";
import { describe, expect, it } from "vitest";

import { type ChainRow, computeHash, GENESIS_PREV_HASH, verifyChainRows } from "./audit.hash.js";

/** Build a valid chain from a list of `data` payloads, mirroring the service's rules. */
function buildChain(datas: JsonObject[]): ChainRow[] {
  const rows: ChainRow[] = [];
  let prevHash = GENESIS_PREV_HASH;
  datas.forEach((data, i) => {
    const hash = computeHash(prevHash, data);
    rows.push({ seq: i + 1, prevHash, hash, data });
    prevHash = hash;
  });
  return rows;
}

describe("GENESIS_PREV_HASH", () => {
  it("is 64 hex zeros (SHA-256 digest width)", () => {
    expect(GENESIS_PREV_HASH).toBe("0".repeat(64));
    expect(GENESIS_PREV_HASH).toMatch(/^0{64}$/);
  });
});

describe("computeHash", () => {
  it("is deterministic for the same input", () => {
    const a = computeHash(GENESIS_PREV_HASH, { action: "refund", amount: 100 });
    const b = computeHash(GENESIS_PREV_HASH, { action: "refund", amount: 100 });
    expect(a).toBe(b);
  });

  it("is independent of JSON key order (via canonicalize)", () => {
    const a = computeHash(GENESIS_PREV_HASH, { a: 1, b: 2, nested: { x: 1, y: 2 } });
    const b = computeHash(GENESIS_PREV_HASH, { nested: { y: 2, x: 1 }, b: 2, a: 1 });
    expect(a).toBe(b);
  });

  it("changes when data changes", () => {
    const a = computeHash(GENESIS_PREV_HASH, { amount: 100 });
    const b = computeHash(GENESIS_PREV_HASH, { amount: 101 });
    expect(a).not.toBe(b);
  });

  it("changes when prevHash changes (links to the previous event)", () => {
    const data = { amount: 100 };
    const a = computeHash(GENESIS_PREV_HASH, data);
    const b = computeHash("f".repeat(64), data);
    expect(a).not.toBe(b);
  });

  it("returns a 64-char lowercase hex digest", () => {
    expect(computeHash(GENESIS_PREV_HASH, { x: 1 })).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("verifyChainRows", () => {
  it("reports an empty chain as intact with count 0", () => {
    expect(verifyChainRows([])).toEqual({ intact: true, count: 0 });
  });

  it("verifies a well-formed chain", () => {
    const rows = buildChain([{ a: 1 }, { b: 2 }, { c: 3 }]);
    expect(verifyChainRows(rows)).toEqual({ intact: true, count: 3 });
  });

  it("detects tampering with an event's data at exactly that seq", () => {
    const rows = buildChain([{ a: 1 }, { b: 2 }, { c: 3 }]);
    // Mutate the data of seq 2 while leaving its stored hash intact → recompute mismatch.
    const tampered = rows.map((r) => (r.seq === 2 ? { ...r, data: { b: 999 } } : r));
    expect(verifyChainRows(tampered)).toEqual({
      intact: false,
      count: 3,
      firstBrokenSeq: 2,
    });
  });

  it("detects a tampered stored hash", () => {
    const rows = buildChain([{ a: 1 }, { b: 2 }]);
    const tampered = rows.map((r) => (r.seq === 1 ? { ...r, hash: "0".repeat(64) } : r));
    // seq 1's hash is wrong → broken at 1 (and seq 2's prevHash would also diverge).
    expect(verifyChainRows(tampered).firstBrokenSeq).toBe(1);
  });

  it("detects a broken prev_hash link", () => {
    const rows = buildChain([{ a: 1 }, { b: 2 }]);
    const tampered = rows.map((r) => (r.seq === 2 ? { ...r, prevHash: "a".repeat(64) } : r));
    expect(verifyChainRows(tampered).firstBrokenSeq).toBe(2);
  });

  it("detects a seq gap", () => {
    const rows = buildChain([{ a: 1 }, { b: 2 }, { c: 3 }]);
    const withGap = [rows[0]!, rows[2]!]; // drop seq 2
    expect(verifyChainRows(withGap).firstBrokenSeq).toBe(3);
  });

  it("detects a chain that does not start at seq 1", () => {
    const rows = buildChain([{ a: 1 }]);
    const shifted = [{ ...rows[0]!, seq: 2 }];
    expect(verifyChainRows(shifted).intact).toBe(false);
  });
});
