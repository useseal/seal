import type { JsonObject } from "@seal-dev/shared";
import { describe, expect, it } from "vitest";

import {
  CURRENT_HASH_VERSION,
  type ChainRow,
  type HashInput,
  computeHash,
  GENESIS_PREV_HASH,
  verifyChainRows,
} from "./audit.hash.js";

interface EventInput {
  readonly orgId?: string;
  readonly type?: string;
  readonly actor?: string;
  readonly data: JsonObject;
  readonly version?: number;
}

function buildChain(events: EventInput[]): ChainRow[] {
  const rows: ChainRow[] = [];
  let prevHash = GENESIS_PREV_HASH;
  events.forEach((e, i) => {
    const version = e.version ?? CURRENT_HASH_VERSION;
    const input: HashInput = {
      seq: i + 1,
      orgId: e.orgId ?? "org-1",
      type: e.type ?? "policy.evaluated",
      actor: e.actor ?? '{"type":"system","id":"x"}',
      data: e.data,
    };
    const hash = computeHash(prevHash, input, version);
    rows.push({ ...input, prevHash, hash, hashVersion: version });
    prevHash = hash;
  });
  return rows;
}

describe("GENESIS_PREV_HASH", () => {
  it("is 64 hex zeros (SHA-256 digest width)", () => {
    expect(GENESIS_PREV_HASH).toMatch(/^0{64}$/);
  });
});

const base: HashInput = {
  seq: 1,
  orgId: "org-1",
  type: "policy.evaluated",
  actor: '{"type":"system","id":"x"}',
  data: { amount: 100 },
};

describe("computeHash (v2)", () => {
  it("is deterministic and key-order independent", () => {
    const a = computeHash(GENESIS_PREV_HASH, { ...base, data: { a: 1, b: 2 } }, 2);
    const b = computeHash(GENESIS_PREV_HASH, { ...base, data: { b: 2, a: 1 } }, 2);
    expect(a).toBe(b);
  });

  it("changes when data, type, actor, seq or orgId change", () => {
    const ref = computeHash(GENESIS_PREV_HASH, base, 2);
    expect(computeHash(GENESIS_PREV_HASH, { ...base, data: { amount: 101 } }, 2)).not.toBe(ref);
    expect(computeHash(GENESIS_PREV_HASH, { ...base, type: "approval.approved" }, 2)).not.toBe(ref);
    expect(computeHash(GENESIS_PREV_HASH, { ...base, actor: '{"type":"user"}' }, 2)).not.toBe(ref);
    expect(computeHash(GENESIS_PREV_HASH, { ...base, seq: 2 }, 2)).not.toBe(ref);
    expect(computeHash(GENESIS_PREV_HASH, { ...base, orgId: "org-2" }, 2)).not.toBe(ref);
  });

  it("v1 covers only data (legacy)", () => {
    const a = computeHash(GENESIS_PREV_HASH, base, 1);
    const b = computeHash(GENESIS_PREV_HASH, { ...base, type: "approval.approved" }, 1);
    expect(a).toBe(b);
  });
});

describe("verifyChainRows", () => {
  it("verifies a well-formed v2 chain", () => {
    const rows = buildChain([{ data: { a: 1 } }, { data: { b: 2 } }, { data: { c: 3 } }]);
    expect(verifyChainRows(rows)).toEqual({ intact: true, count: 3 });
  });

  it("detects tampering with an event's data", () => {
    const rows = buildChain([{ data: { a: 1 } }, { data: { b: 2 } }]);
    const tampered = rows.map((r) => (r.seq === 2 ? { ...r, data: { b: 999 } } : r));
    expect(verifyChainRows(tampered).firstBrokenSeq).toBe(2);
  });

  it("detects tampering with an event's actor (now inside the hash)", () => {
    const rows = buildChain([{ data: { a: 1 } }, { data: { b: 2 } }]);
    const tampered = rows.map((r) =>
      r.seq === 1 ? { ...r, actor: '{"type":"user","id":"attacker"}' } : r,
    );
    expect(verifyChainRows(tampered).firstBrokenSeq).toBe(1);
  });

  it("detects tampering with an event's type (now inside the hash)", () => {
    const rows = buildChain([{ data: { a: 1 } }, { data: { b: 2 } }]);
    const tampered = rows.map((r) => (r.seq === 2 ? { ...r, type: "approval.rejected" } : r));
    expect(verifyChainRows(tampered).firstBrokenSeq).toBe(2);
  });

  it("verifies a mixed v1/v2 chain (legacy rows before the upgrade)", () => {
    const rows = buildChain([
      { data: { a: 1 }, version: 1 },
      { data: { b: 2 }, version: 1 },
      { data: { c: 3 }, version: 2 },
    ]);
    expect(verifyChainRows(rows).intact).toBe(true);
  });

  it("detects a broken prev_hash link", () => {
    const rows = buildChain([{ data: { a: 1 } }, { data: { b: 2 } }]);
    const tampered = rows.map((r) => (r.seq === 2 ? { ...r, prevHash: "a".repeat(64) } : r));
    expect(verifyChainRows(tampered).firstBrokenSeq).toBe(2);
  });

  it("detects a seq gap", () => {
    const rows = buildChain([{ data: { a: 1 } }, { data: { b: 2 } }, { data: { c: 3 } }]);
    const withGap = [rows[0]!, rows[2]!];
    expect(verifyChainRows(withGap).firstBrokenSeq).toBe(3);
  });
});
