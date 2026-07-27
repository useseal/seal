import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { ApprovalRequestView } from "@seal-dev/shared";
import { describe, expect, it, vi } from "vitest";

import { createLocalGate } from "../gate/local.js";

import { createLocalAuditLog, readAuditLog, verifyAuditLog } from "./jsonl.js";
import { recordToAuditLog } from "./record.js";

const allowPolicy = {
  match: {},
  rules: [{ when: [], then: "allow" as const }],
  approvers: {
    channel: "dashboard" as const,
    users: [],
    teams: [],
    escalation: [],
    timeoutSeconds: 60,
    onTimeout: "deny" as const,
  },
};

async function logPath(): Promise<string> {
  return join(await mkdtemp(join(tmpdir(), "seal-record-")), "audit.jsonl");
}

const input = { action: "create_refund", payload: { amount: 100 }, policyKey: "refunds" };

// Appends are fire-and-forget, so the assertion has to wait for the file to catch up.
// A fixed sleep races the writer and fails under load.
async function settled<T>(read: () => Promise<T[]>, count: number, timeoutMs = 5000): Promise<T[]> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const items = await read();
    if (items.length >= count || Date.now() >= deadline) return items;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

describe("recordToAuditLog", () => {
  it("writes a verifiable trail for an auto-approved call", async () => {
    const path = await logPath();
    const log = createLocalAuditLog({ path });
    const gate = createLocalGate({
      policies: { refunds: allowPolicy },
      onEvent: recordToAuditLog(log, () => undefined),
    });

    await gate.require(input);

    const records = await settled(() => readAuditLog(path), 3);
    expect(records.map((r) => r.type)).toEqual([
      "policy.evaluated",
      "approval.created",
      "approval.decided",
    ]);
    await expect(verifyAuditLog(path)).resolves.toMatchObject({ intact: true });
  });

  it("records the verdict and the policy key that produced it", async () => {
    const path = await logPath();
    const log = createLocalAuditLog({ path });
    const gate = createLocalGate({
      policies: { refunds: allowPolicy },
      onEvent: recordToAuditLog(log, () => undefined),
    });

    await gate.require(input);

    const [evaluated] = await settled(() => readAuditLog(path), 1);
    expect(evaluated?.data).toMatchObject({ policyKey: "refunds", verdict: "allow" });
  });

  it("surfaces an append failure instead of swallowing it", async () => {
    const onError = vi.fn();
    const log = { append: () => Promise.reject(new Error("disk full")) };
    const record = recordToAuditLog(log, onError);
    const view = { id: "x", status: "approved", action: "a", payload: {} } as ApprovalRequestView;

    record({ type: "approval.created", view });
    await settled(() => Promise.resolve(onError.mock.calls), 1);

    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "disk full" }));
  });
});
