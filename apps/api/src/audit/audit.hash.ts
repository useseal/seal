import { createHash } from "node:crypto";

import { canonicalize, type JsonObject } from "@sentinel/shared";

export const GENESIS_PREV_HASH = "0".repeat(64);

export function computeHash(prevHash: string, data: JsonObject): string {
  return createHash("sha256")
    .update(prevHash + canonicalize(data), "utf8")
    .digest("hex");
}

export interface ChainRow {
  readonly seq: number;
  readonly prevHash: string;
  readonly hash: string;
  readonly data: JsonObject;
}

export interface VerifyChainResult {
  readonly intact: boolean;
  readonly count: number;
  readonly firstBrokenSeq?: number;
}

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
