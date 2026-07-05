import { describe, expect, it, vi } from "vitest";

import { createGate } from "./client.js";

const ID = "44444444-4444-4444-4444-444444444444";

function res(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const approvalView = {
  id: ID,
  status: "approved" as const,
  action: "refund",
  payload: {},
  createdAt: new Date().toISOString(),
  expiresAt: null,
};

describe("createGate", () => {
  it("requires apiKey and baseUrl", () => {
    expect(() => createGate({ apiKey: "", baseUrl: "https://api.test" })).toThrow();
    expect(() => createGate({ apiKey: "k", baseUrl: "" })).toThrow();
  });

  it("sends the API key as a bearer token and trims a trailing slash", async () => {
    const fetchMock = vi.fn().mockResolvedValue(res(approvalView));
    const gate = createGate({
      apiKey: "sk_live_123",
      baseUrl: "https://api.test/",
      fetch: fetchMock,
    });

    await gate.resume(ID);
    const [url, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe(`https://api.test/v1/approvals/${ID}`);
    expect(init.headers).toMatchObject({ authorization: "Bearer sk_live_123" });
  });

  it("resume returns the current approval view", async () => {
    const fetchMock = vi.fn().mockResolvedValue(res(approvalView));
    const gate = createGate({
      apiKey: "k",
      baseUrl: "https://api.test",
      fetch: fetchMock,
    });
    const out = await gate.resume(ID);
    expect(out.id).toBe(ID);
  });
});
