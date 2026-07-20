import type { ApprovalStatus } from "@seal-dev/shared";
import { describe, expect, it, vi } from "vitest";

import { createGate } from "./client.js";
import {
  ApprovalExpiredError,
  ApprovalPendingError,
  ApprovalRejectedError,
  GateApiError,
} from "./errors.js";

const ID = "33333333-3333-3333-3333-333333333333";

function view(status: ApprovalStatus, extra: Record<string, unknown> = {}) {
  return {
    id: ID,
    status,
    action: "refund",
    payload: { amount: 5 },
    createdAt: new Date().toISOString(),
    expiresAt: null,
    ...extra,
  };
}

function res(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function gateWith(fetchMock: typeof fetch) {
  return createGate({ apiKey: "sk_test", baseUrl: "https://api.test/", fetch: fetchMock });
}

const input = { action: "refund", payload: { amount: 5 }, policyKey: "default" };

describe("gate.require", () => {
  it("resolves immediately on auto-approve without polling", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(res(view("approved")));
    const gate = gateWith(fetchMock);

    const out = await gate.require(input);
    expect(out.status).toBe("approved");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![0]).toBe("https://api.test/v1/approvals");
  });

  it("long-polls a pending request until it is decided", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(res(view("pending"), 201))
      .mockResolvedValueOnce(res(view("approved")));
    const gate = gateWith(fetchMock);

    const out = await gate.require(input, { waitSeconds: 10 });
    expect(out.status).toBe("approved");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1]![0])).toBe(`https://api.test/v1/approvals/${ID}?wait=10`);
  });

  it("throws a typed rejection carrying reviewer feedback", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(res(view("rejected", { feedback: "too risky" }), 201));
    const gate = gateWith(fetchMock);

    const err = await gate.require(input).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApprovalRejectedError);
    expect((err as ApprovalRejectedError).feedback).toBe("too risky");
  });

  it("throws a typed expiry error", async () => {
    const fetchMock = vi.fn().mockResolvedValue(res(view("expired"), 201));
    const gate = gateWith(fetchMock);
    await expect(gate.require(input)).rejects.toBeInstanceOf(ApprovalExpiredError);
  });

  it("returns the pending handle when polling is disabled", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(res(view("pending"), 201));
    const gate = gateWith(fetchMock);

    const out = await gate.require(input, { poll: false });
    expect(out.status).toBe("pending");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("gives up with ApprovalPendingError once the timeout budget elapses", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(res(view("pending"), 201));
    const gate = gateWith(fetchMock);

    await expect(gate.require(input, { timeoutMs: 0 })).rejects.toBeInstanceOf(
      ApprovalPendingError,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("surfaces a GateApiError on a non-2xx response", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(res({ error: "boom" }, 500));
    const gate = gateWith(fetchMock);
    await expect(gate.require(input)).rejects.toBeInstanceOf(GateApiError);
  });
});
