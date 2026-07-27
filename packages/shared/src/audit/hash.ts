import { createHash } from "node:crypto";

import { canonicalize } from "../canonicalize.js";
import type { JsonObject } from "../schemas/json.js";

export const GENESIS_PREV_HASH = "0".repeat(64);
export const CURRENT_HASH_VERSION = 2;

export interface HashInput {
  readonly seq: number;
  readonly orgId: string;
  readonly type: string;
  readonly actor: string;
  readonly data: JsonObject;
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function computeHash(prevHash: string, input: HashInput, version: number): string {
  if (version === 1) return sha256Hex(prevHash + canonicalize(input.data));
  return sha256Hex(
    prevHash +
      canonicalize({
        seq: input.seq,
        orgId: input.orgId,
        type: input.type,
        actor: input.actor,
        data: input.data,
      }),
  );
}

export interface ChainRow {
  readonly seq: number;
  readonly orgId: string;
  readonly prevHash: string;
  readonly hash: string;
  readonly hashVersion: number;
  readonly type: string;
  readonly actor: string;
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
    const recomputed = computeHash(prevHash, row, row.hashVersion);
    if (row.seq !== expectedSeq || row.prevHash !== prevHash || row.hash !== recomputed) {
      return { intact: false, count: rows.length, firstBrokenSeq: row.seq };
    }
    prevHash = row.hash;
    expectedSeq += 1;
  }
  return { intact: true, count: rows.length };
}
