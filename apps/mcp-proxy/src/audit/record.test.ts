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

async function flush(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 10));
}

describe("recordToAuditLog", () => {
  it("writes a verifiable trail for an auto-approved call", async () => {
    const path = await logPath();
    const log = await createLocalAuditLog({ path });
    const gate = createLocalGate({
      policies: { refunds: allowPolicy },
      onEvent: recordToAuditLog(log, () => undefined),
    });

    await gate.require(input);
    await flush();

    const records = await readAuditLog(path);
    expect(records.map((r) => r.type)).toEqual([
      "policy.evaluated",
      "approval.created",
      "approval.decided",
    ]);
    await expect(verifyAuditLog(path)).resolves.toMatchObject({ intact: true });
  });

  it("records the verdict and the policy key that produced it", async () => {
    const path = await logPath();
    const log = await createLocalAuditLog({ path });
    const gate = createLocalGate({
      policies: { refunds: allowPolicy },
      onEvent: recordToAuditLog(log, () => undefined),
    });

    await gate.require(input);
    await flush();

    const [evaluated] = await readAuditLog(path);
    expect(evaluated?.data).toMatchObject({ policyKey: "refunds", verdict: "allow" });
  });

  it("surfaces an append failure instead of swallowing it", async () => {
    const onError = vi.fn();
    const log = { append: () => Promise.reject(new Error("disk full")) };
    const record = recordToAuditLog(log, onError);
    const view = { id: "x", status: "approved", action: "a", payload: {} } as ApprovalRequestView;

    record({ type: "approval.created", view });
    await flush();

    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "disk full" }));
  });
});
