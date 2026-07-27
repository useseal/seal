import type { PolicyDefinition } from "@seal-dev/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createLocalGate, DEFAULT_LOCAL_TTL_SECONDS } from "./local.js";

function policy(overrides: Partial<PolicyDefinition> = {}): PolicyDefinition {
  return {
    match: {},
    rules: [],
    approvers: {
      channel: "dashboard",
      users: [],
      teams: [],
      escalation: [],
      timeoutSeconds: 60,
      onTimeout: "deny",
    },
    ...overrides,
  };
}

const input = {
  action: "create_refund",
  payload: { amount: 100 },
  policyKey: "refunds",
} as const;

describe("createLocalGate", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("auto-approves when the policy allows", async () => {
    const gate = createLocalGate({
      policies: { refunds: policy({ rules: [{ when: [], then: "allow" }] }) },
    });

    const view = await gate.require(input);

    expect(view.status).toBe("approved");
    expect(view.expiresAt).toBeNull();
  });

  it("holds a pending approval when the policy requires one", async () => {
    const gate = createLocalGate({
      policies: { refunds: policy({ rules: [{ when: [], then: "require_approval" }] }) },
    });

    const view = await gate.require(input);

    expect(view.status).toBe("pending");
    expect(view.expiresAt).not.toBeNull();
  });

  it("fails closed on an unknown policy key", async () => {
    const gate = createLocalGate({ policies: {} });

    const view = await gate.require(input);

    expect(view.status).toBe("pending");
    expect(view.unresolvedPolicyKey).toBe("refunds");
  });

  it("uses the default ttl when the policy key is unknown", async () => {
    const gate = createLocalGate({ policies: {} });

    const view = await gate.require(input);

    const ttlMs = Date.parse(view.expiresAt ?? "") - Date.parse(view.createdAt);
    expect(ttlMs).toBe(DEFAULT_LOCAL_TTL_SECONDS * 1000);
  });

  it("resolves a waiter when the approval is decided", async () => {
    const gate = createLocalGate({
      policies: { refunds: policy({ rules: [{ when: [], then: "require_approval" }] }) },
    });
    const created = await gate.require(input);

    const waiting = gate.wait(created.id);
    await gate.decide(created.id, { verdict: "approved" });

    await expect(waiting).resolves.toMatchObject({ status: "approved" });
  });

  it("carries feedback and an edited payload onto the decided view", async () => {
    const gate = createLocalGate({
      policies: { refunds: policy({ rules: [{ when: [], then: "require_approval" }] }) },
    });
    const created = await gate.require(input);

    const decided = await gate.decide(created.id, {
      verdict: "approved",
      feedback: "capped",
      editedPayload: { amount: 50 },
    });

    expect(decided.feedback).toBe("capped");
    expect(decided.editedPayload).toEqual({ amount: 50 });
  });

  it("expires a pending approval once its ttl elapses", async () => {
    const gate = createLocalGate({
      policies: { refunds: policy({ rules: [{ when: [], then: "require_approval" }] }) },
    });
    const created = await gate.require(input);

    const waiting = gate.wait(created.id);
    vi.advanceTimersByTime(60_000);

    await expect(waiting).resolves.toMatchObject({ status: "expired" });
  });

  it("refuses to decide an approval that already settled", async () => {
    const gate = createLocalGate({
      policies: { refunds: policy({ rules: [{ when: [], then: "require_approval" }] }) },
    });
    const created = await gate.require(input);
    await gate.decide(created.id, { verdict: "rejected" });

    await expect(gate.decide(created.id, { verdict: "approved" })).rejects.toMatchObject({
      kind: "conflict",
    });
  });

  it("refuses to decide an expired approval", async () => {
    const gate = createLocalGate({
      policies: { refunds: policy({ rules: [{ when: [], then: "require_approval" }] }) },
    });
    const created = await gate.require(input);
    vi.advanceTimersByTime(60_000);

    await expect(gate.decide(created.id, { verdict: "approved" })).rejects.toMatchObject({
      kind: "conflict",
    });
  });

  it("rejects wait and decide for an unknown id", async () => {
    const gate = createLocalGate({ policies: {} });

    await expect(gate.wait("missing")).rejects.toMatchObject({ kind: "not_found" });
    await expect(gate.decide("missing", { verdict: "approved" })).rejects.toMatchObject({
      kind: "not_found",
    });
  });

  it("rejects with an Error so the interceptor keeps the message", async () => {
    const gate = createLocalGate({ policies: {} });

    await expect(gate.wait("missing")).rejects.toBeInstanceOf(Error);
    await expect(gate.wait("missing")).rejects.toThrow("No local approval missing");
  });

  it("honours a caller-supplied default ttl", async () => {
    const gate = createLocalGate({ policies: {}, defaultTtlSeconds: 10 });

    const view = await gate.require(input);

    expect(Date.parse(view.expiresAt ?? "") - Date.parse(view.createdAt)).toBe(10_000);
  });

  it("returns a settled approval from wait without blocking", async () => {
    const gate = createLocalGate({
      policies: { refunds: policy({ rules: [{ when: [], then: "allow" }] }) },
    });
    const created = await gate.require(input);

    await expect(gate.wait(created.id)).resolves.toMatchObject({ status: "approved" });
  });

  it("rejects immediately when the policy denies", async () => {
    const gate = createLocalGate({
      policies: { refunds: policy({ rules: [{ when: [], then: "deny" }] }) },
    });

    await expect(gate.require(input)).rejects.toMatchObject({ kind: "rejected" });

    const stored = gate.list();
    expect(stored).toHaveLength(1);
    expect(stored[0]?.view.status).toBe("rejected");
    expect(stored[0]?.view.expiresAt).toBeNull();
    expect(stored[0]?.verdict).toBe("deny");
  });

  it("settles a pending approval with the decider's verdict", async () => {
    const gate = createLocalGate({
      policies: { refunds: policy({ rules: [{ when: [], then: "require_approval" }] }) },
      decider: () => Promise.resolve({ verdict: "approved" }),
    });

    const created = await gate.require(input);

    expect(created.status).toBe("pending");
    await expect(gate.wait(created.id)).resolves.toMatchObject({ status: "approved" });
  });

  it("leaves the approval pending when the decider declines to answer", async () => {
    const gate = createLocalGate({
      policies: { refunds: policy({ rules: [{ when: [], then: "require_approval" }] }) },
      decider: () => Promise.resolve(undefined),
    });
    const created = await gate.require(input);

    const waiting = gate.wait(created.id);
    await vi.advanceTimersByTimeAsync(60_000);

    await expect(waiting).resolves.toMatchObject({ status: "expired" });
  });

  it("fails closed when the decider throws", async () => {
    const gate = createLocalGate({
      policies: { refunds: policy({ rules: [{ when: [], then: "require_approval" }] }) },
      decider: () => Promise.reject(new Error("terminal gone")),
    });
    const created = await gate.require(input);

    await expect(gate.wait(created.id)).resolves.toMatchObject({ status: "rejected" });
  });

  it("aborts the decider once the approval settles another way", async () => {
    let seen: AbortSignal | undefined;
    const gate = createLocalGate({
      policies: { refunds: policy({ rules: [{ when: [], then: "require_approval" }] }) },
      decider: (_view, signal) => {
        seen = signal;
        return new Promise(() => undefined);
      },
    });
    const created = await gate.require(input);

    expect(seen?.aborted).toBe(false);
    await gate.decide(created.id, { verdict: "rejected" });

    expect(seen?.aborted).toBe(true);
  });

  it("records the policy verdict alongside the view", async () => {
    const gate = createLocalGate({
      policies: { refunds: policy({ rules: [{ when: [], then: "require_approval" }] }) },
    });
    const created = await gate.require(input);

    expect(gate.get(created.id)?.verdict).toBe("require_approval");
    expect(gate.list()).toHaveLength(1);
  });
});
