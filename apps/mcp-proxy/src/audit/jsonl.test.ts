import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  createLocalAuditLog,
  parseAuditLog,
  readAuditLog,
  verifyAuditLog,
  type LocalAuditRecord,
} from "./jsonl.js";

async function logPath(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "seal-audit-"));
  return join(dir, "audit.jsonl");
}

describe("local audit log", () => {
  it("chains hashes across appends", async () => {
    const path = await logPath();
    const log = await createLocalAuditLog({ path });

    const first = await log.append({ type: "approval.created", data: { a: 1 } });
    const second = await log.append({ type: "approval.decided", data: { a: 2 } });

    expect(first.seq).toBe(1);
    expect(first.prevHash).toBe("0".repeat(64));
    expect(second.seq).toBe(2);
    expect(second.prevHash).toBe(first.hash);
    await expect(verifyAuditLog(path)).resolves.toEqual({ intact: true, count: 2 });
  });

  it("resumes the chain when reopening an existing log", async () => {
    const path = await logPath();
    const first = await createLocalAuditLog({ path });
    const one = await first.append({ type: "approval.created", data: {} });

    const reopened = await createLocalAuditLog({ path });
    const two = await reopened.append({ type: "approval.decided", data: {} });

    expect(two.seq).toBe(2);
    expect(two.prevHash).toBe(one.hash);
    await expect(verifyAuditLog(path)).resolves.toMatchObject({ intact: true });
  });

  it("keeps the chain intact under concurrent appends", async () => {
    const path = await logPath();
    const log = await createLocalAuditLog({ path });

    await Promise.all(
      Array.from({ length: 25 }, (_, i) => log.append({ type: "approval.created", data: { i } })),
    );

    const records = await readAuditLog(path);
    expect(records.map((r) => r.seq)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
    await expect(verifyAuditLog(path)).resolves.toEqual({ intact: true, count: 25 });
  });

  it("detects a tampered record", async () => {
    const path = await logPath();
    const log = await createLocalAuditLog({ path });
    await log.append({ type: "approval.created", data: { amount: 1 } });
    await log.append({ type: "approval.decided", data: { amount: 1 } });

    const records = parseAuditLog(await readFile(path, "utf8"));
    const tampered = records.map((r, i): LocalAuditRecord =>
      i === 1 ? { ...r, data: { amount: 9999 } } : r,
    );
    await writeFile(path, tampered.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");

    await expect(verifyAuditLog(path)).resolves.toMatchObject({
      intact: false,
      firstBrokenSeq: 2,
    });
  });

  it("detects a removed record", async () => {
    const path = await logPath();
    const log = await createLocalAuditLog({ path });
    await log.append({ type: "approval.created", data: {} });
    await log.append({ type: "approval.decided", data: {} });
    await log.append({ type: "approval.expired", data: {} });

    const records = parseAuditLog(await readFile(path, "utf8"));
    const without = [records[0], records[2]].filter((r) => r !== undefined);
    await writeFile(path, without.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");

    await expect(verifyAuditLog(path)).resolves.toMatchObject({ intact: false });
  });

  it("treats a missing log as empty and intact", async () => {
    const path = await logPath();

    await expect(readAuditLog(path)).resolves.toEqual([]);
    await expect(verifyAuditLog(path)).resolves.toEqual({ intact: true, count: 0 });
  });

  it("ignores blank lines when parsing", () => {
    expect(parseAuditLog("\n\n")).toEqual([]);
  });
});
