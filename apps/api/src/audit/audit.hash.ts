/**
 * Hash-chain primitives for the tamper-evident audit log (PROJECT.md §3.4 + §5).
 *
 * Each event's `hash = sha256(prev_hash + canonicalize(data))`, where `prev_hash` is the
 * previous event's `hash` in the same org's chain. `canonicalize` (from `@sentinel/shared`)
 * guarantees byte-identical output regardless of JSON key order, so a chain recomputed
 * offline reproduces exactly — the basis of the cheap-compliance guarantee.
 *
 * Pure and I/O-free: fully unit-testable without a database.
 */
import { createHash } from "node:crypto";

import { canonicalize, type JsonObject } from "@sentinel/shared";

/**
 * The `prev_hash` of the genesis (first, `seq = 1`) event in every org chain.
 * A fixed, well-known constant so verification has a deterministic anchor: 64 hex zeros
 * (the width of a SHA-256 digest, distinguishable from any real hash by construction).
 */
export const GENESIS_PREV_HASH = "0".repeat(64);

/** `sha256(prevHash + canonicalize(data))` as a lowercase hex string. */
export function computeHash(prevHash: string, data: JsonObject): string {
  return createHash("sha256")
    .update(prevHash + canonicalize(data), "utf8")
    .digest("hex");
}

/** The fields of one event needed to verify the chain (a subset of the stored row). */
export interface ChainRow {
  readonly seq: number;
  readonly prevHash: string;
  readonly hash: string;
  readonly data: JsonObject;
}

export interface VerifyChainResult {
  /** True when every event chains correctly and `seq` is gap-free from 1. */
  readonly intact: boolean;
  /** Number of events inspected. */
  readonly count: number;
  /** The first `seq` that fails verification, when `intact` is false. */
  readonly firstBrokenSeq?: number;
}

/**
 * Pure chain verification: recomputes from genesis and returns the first `seq` where the
 * stored `seq`, `prev_hash`, or `hash` disagrees — i.e. tampering or a gap. `rows` MUST be
 * ordered by ascending `seq`. Kept I/O-free so tamper detection is unit-testable without a
 * database (the DB append-only guard forbids the UPDATE that would otherwise simulate it).
 */
export function verifyChainRows(rows: readonly ChainRow[]): VerifyChainResult {
  let prevHash = GENESIS_PREV_HASH;
  let expectedSeq = 1;
  for (const row of rows) {
    const recomputed = computeHash(prevHash, row.data);
    if (row.seq !== expectedSeq || row.prevHash !== prevHash || row.hash !== recomputed) {
      return { intact: false, count: rows.length, firstBrokenSeq: row.seq };
    }
    prevHash = row.hash;
    expectedSeq += 1;
  }
  return { intact: true, count: rows.length };
}
