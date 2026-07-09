import type { ApprovalStatus } from "@sentinel/shared";
import { describe, expect, it, vi } from "vitest";

import { createGate } from "./client.js";
import { ApprovalExpiredError, ApprovalRejectedError } from "./errors.js";

const ID = "44444444-4444-4444-4444-444444444444";

function view(status: ApprovalStatus, extra: Record<string, unknown> = {}) {
  return {
    id: ID,
    status,
    action: "sentinel.ask",
    payload: { question: "What's the refund reason?" },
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

const input = { question: "What's the refund reason?", policyKey: "asks" };

describe("gate.ask", () => {
  it("posts a sentinel.ask request carrying the question as payload", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(res(view("approved", { feedback: "Duplicate charge." })));
    const gate = gateWith(fetchMock);

    const out = await gate.ask(input);
    expect(out).toEqual({ answer: "Duplicate charge.", approvalId: ID });

    const raw = (fetchMock.mock.calls[0]![1] as { body?: string }).body ?? "";
    const body = JSON.parse(raw) as {
      action: string;
      payload: { question: string };
      policyKey: string;
    };
    expect(body.action).toBe("sentinel.ask");
    expect(body.payload.question).toBe("What's the refund reason?");
    expect(body.policyKey).toBe("asks");
  });

  it("long-polls until answered and returns the human's text", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(res(view("pending"), 201))
      .mockResolvedValueOnce(res(view("approved", { feedback: "Ship it." })));
    const gate = gateWith(fetchMock);

    const out = await gate.ask(input, { waitSeconds: 10 });
    expect(out.answer).toBe("Ship it.");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns an empty answer when approved without feedback", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(res(view("approved")));
    const gate = gateWith(fetchMock);
    const out = await gate.ask(input);
    expect(out.answer).toBe("");
  });

  it("throws on a declined ask (rejected)", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(res(view("rejected", { feedback: "no" }), 201));
    const gate = gateWith(fetchMock);
    await expect(gate.ask(input)).rejects.toBeInstanceOf(ApprovalRejectedError);
  });

  it("throws on an expired ask", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(res(view("expired"), 201));
    const gate = gateWith(fetchMock);
    await expect(gate.ask(input)).rejects.toBeInstanceOf(ApprovalExpiredError);
  });
});
