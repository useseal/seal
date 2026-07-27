import { appendFile, readFile } from "node:fs/promises";

import {
  computeHash,
  CURRENT_HASH_VERSION,
  GENESIS_PREV_HASH,
  verifyChainRows,
  type AuditEventType,
  type ChainRow,
  type JsonObject,
  type VerifyChainResult,
} from "@seal-dev/shared";

// The cloud scopes the chain by organisation; a local log has no tenants, but the
// hash preimage binds orgId, so it needs a stable value to bind to.
export const LOCAL_ORG_ID = "local";
export const LOCAL_ACTOR = "local";

export interface LocalAuditRecord extends ChainRow {
  readonly createdAt: string;
}

export interface AppendInput {
  readonly type: AuditEventType;
  readonly data: JsonObject;
  readonly actor?: string;
}

export interface LocalAuditLog {
  append(input: AppendInput): Promise<LocalAuditRecord>;
}

export interface LocalAuditLogOptions {
  readonly path: string;
  readonly now?: () => number;
}

export function parseAuditLog(contents: string): LocalAuditRecord[] {
  const records: LocalAuditRecord[] = [];
  for (const line of contents.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    records.push(JSON.parse(trimmed) as LocalAuditRecord);
  }
  return records;
}

export async function readAuditLog(path: string): Promise<LocalAuditRecord[]> {
  try {
    return parseAuditLog(await readFile(path, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export async function verifyAuditLog(path: string): Promise<VerifyChainResult> {
  return verifyChainRows(await readAuditLog(path));
}

export function createLocalAuditLog(options: LocalAuditLogOptions): LocalAuditLog {
  const now = options.now ?? Date.now;
  let seq = 0;
  let prevHash = GENESIS_PREV_HASH;

  // Appends must not interleave: seq and prevHash are read-modify-write state, and a
  // concurrent write would fork the chain into something verify() reports as broken.
  // Reading an existing file seeds that state, so it is the head of the same queue
  // rather than an await at construction — callers stay synchronous.
  let queue: Promise<unknown> = readAuditLog(options.path).then((existing) => {
    const last = existing.at(-1);
    seq = last?.seq ?? 0;
    prevHash = last?.hash ?? GENESIS_PREV_HASH;
  });

  return {
    append(input: AppendInput): Promise<LocalAuditRecord> {
      const run = queue.then(async () => {
        const next = seq + 1;
        const actor = input.actor ?? LOCAL_ACTOR;
        const hash = computeHash(
          prevHash,
          { seq: next, orgId: LOCAL_ORG_ID, type: input.type, actor, data: input.data },
          CURRENT_HASH_VERSION,
        );
        const record: LocalAuditRecord = {
          seq: next,
          orgId: LOCAL_ORG_ID,
          prevHash,
          hash,
          hashVersion: CURRENT_HASH_VERSION,
          type: input.type,
          actor,
          data: input.data,
          createdAt: new Date(now()).toISOString(),
        };
        await appendFile(options.path, `${JSON.stringify(record)}\n`, "utf8");
        seq = next;
        prevHash = hash;
        return record;
      });
      queue = run.catch(() => undefined);
      return run;
    },
  };
}
