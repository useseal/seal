import type { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import type { ApprovalRequestView, DecisionInput, JsonObject } from "@seal-dev/shared";
import { describe, expect, it, vi } from "vitest";

import type { AsyncMode } from "../approval/async.js";

import { createToolsCallInterceptor, type ApprovalGate } from "./tools-call.js";

function view(
  status: ApprovalRequestView["status"],
  editedPayload?: JsonObject,
): ApprovalRequestView {
  return {
    id: "00000000-0000-0000-0000-000000000000",
    status,
    action: "transfer",
    payload: {},
    createdAt: "2026-01-01T00:00:00.000Z",
    expiresAt: null,
    ...(editedPayload !== undefined ? { editedPayload } : {}),
  };
}

interface GateStub {
  require?: (
    input: Parameters<ApprovalGate["require"]>[0],
    opts?: { poll?: boolean },
  ) => Promise<ApprovalRequestView>;
  wait?: () => Promise<ApprovalRequestView>;
  decide?: (input: DecisionInput) => Promise<ApprovalRequestView>;
}

function makeGate(stub: GateStub = {}): ApprovalGate {
  return {
    require: (input, opts) =>
      (stub.require ?? (() => Promise.resolve(view("approved"))))(input, opts),
    wait: () => (stub.wait ?? (() => Promise.resolve(view("approved"))))(),
    decide: (_id, input) =>
      (stub.decide ?? ((i: DecisionInput) => Promise.resolve(view(i.verdict))))(input),
  };
}

function harness(
  gate: ApprovalGate,
  asyncMode?: AsyncMode,
  resolvePolicyKey: (toolName: string) => string | undefined = () => "wire-transfers",
) {
  const toClient: JSONRPCMessage[] = [];
  const toUpstream: JSONRPCMessage[] = [];
  const interceptor = createToolsCallInterceptor({
    gate,
    resolvePolicyKey,
    ...(asyncMode !== undefined ? { asyncMode } : {}),
    sendToClient: (m) => {
      toClient.push(m);
      return Promise.resolve();
    },
    sendToUpstream: (m) => {
      toUpstream.push(m);
      return Promise.resolve();
    },
    onError: () => {},
  });
  return { interceptor, toClient, toUpstream };
}

const toolCall: JSONRPCMessage = {
  jsonrpc: "2.0",
  id: 1,
  method: "tools/call",
  params: { name: "transfer", arguments: { amount: 10000 } },
};

const initializeWithElicitation: JSONRPCMessage = {
  jsonrpc: "2.0",
  id: 0,
  method: "initialize",
  params: { capabilities: { elicitation: {} } },
};

describe("tools/call interceptor", () => {
  it("forwards an auto-approved call to the upstream and does not answer the client", async () => {
    const { interceptor, toClient, toUpstream } = harness(
      makeGate({ require: () => Promise.resolve(view("approved")) }),
    );
    const handled = await interceptor.handleClientMessage(toolCall);
    await vi.waitFor(() => expect(toUpstream).toHaveLength(1));

    expect(handled).toBe(true);
    expect(toUpstream[0]).toBe(toolCall);
    expect(toClient).toHaveLength(0);
  });

  it("relays the edited payload to the upstream on approve-with-edit", async () => {
    const { interceptor, toUpstream } = harness(
      makeGate({ require: () => Promise.resolve(view("approved", { amount: 1 })) }),
    );
    await interceptor.handleClientMessage(toolCall);
    await vi.waitFor(() => expect(toUpstream).toHaveLength(1));

    expect(toUpstream[0]).toMatchObject({
      id: 1,
      method: "tools/call",
      params: { name: "transfer", arguments: { amount: 1 } },
    });
  });

  it("denies a rejected or expired call with an error and never calls the upstream", async () => {
    const { interceptor, toClient, toUpstream } = harness(
      makeGate({ require: () => Promise.reject(new Error("rejected")) }),
    );
    await interceptor.handleClientMessage(toolCall);
    await vi.waitFor(() => expect(toClient).toHaveLength(1));

    expect(toUpstream).toHaveLength(0);
    expect(toClient[0]).toMatchObject({ id: 1, error: { code: -32001 } });
  });

  it("in hold mode blocks on wait then relays the approved call", async () => {
    const { interceptor, toUpstream } = harness(
      makeGate({
        require: () => Promise.resolve(view("pending")),
        wait: () => Promise.resolve(view("approved")),
      }),
    );
    await interceptor.handleClientMessage(toolCall);
    await vi.waitFor(() => expect(toUpstream).toHaveLength(1));
    expect(toUpstream[0]).toBe(toolCall);
  });

  it("in hold mode fails closed when wait resolves to a non-approved status", async () => {
    const { interceptor, toClient, toUpstream } = harness(
      makeGate({
        require: () => Promise.resolve(view("pending")),
        wait: () => Promise.resolve(view("pending")),
      }),
    );
    await interceptor.handleClientMessage(toolCall);
    await vi.waitFor(() => expect(toClient).toHaveLength(1));

    expect(toUpstream).toHaveLength(0);
    expect(toClient[0]).toMatchObject({ id: 1, error: { code: -32001 } });
  });

  it("in pending mode returns a structured pending result with the approval id", async () => {
    const { interceptor, toClient, toUpstream } = harness(
      makeGate({ require: () => Promise.resolve(view("pending")) }),
      "pending",
    );
    await interceptor.handleClientMessage(toolCall);
    await vi.waitFor(() => expect(toClient).toHaveLength(1));

    expect(toUpstream).toHaveLength(0);
    expect(toClient[0]).toMatchObject({
      id: 1,
      result: {
        isError: true,
        structuredContent: {
          seal: { status: "pending", approvalId: "00000000-0000-0000-0000-000000000000" },
        },
      },
    });
  });

  it("approves inline via elicitation when the client advertised the capability", async () => {
    const decide = vi.fn((i: DecisionInput) => Promise.resolve(view(i.verdict)));
    const { interceptor, toClient, toUpstream } = harness(
      makeGate({ require: () => Promise.resolve(view("pending")), decide }),
    );
    await interceptor.handleClientMessage(initializeWithElicitation);
    await interceptor.handleClientMessage(toolCall);

    await vi.waitFor(() => expect(toClient).toHaveLength(1));
    const elicit = toClient[0] as { id: string; method: string };
    expect(elicit.method).toBe("elicitation/create");

    await interceptor.handleClientMessage({
      jsonrpc: "2.0",
      id: elicit.id,
      result: { action: "accept" },
    });

    await vi.waitFor(() => expect(toUpstream).toHaveLength(1));
    expect(decide).toHaveBeenCalledWith(expect.objectContaining({ verdict: "approved" }));
    expect(toUpstream[0]).toBe(toolCall);
  });

  it("rejects inline when the client declines the elicitation", async () => {
    const { interceptor, toClient, toUpstream } = harness(
      makeGate({ require: () => Promise.resolve(view("pending")) }),
    );
    await interceptor.handleClientMessage(initializeWithElicitation);
    await interceptor.handleClientMessage(toolCall);

    await vi.waitFor(() => expect(toClient).toHaveLength(1));
    const elicit = toClient[0] as { id: string };
    await interceptor.handleClientMessage({
      jsonrpc: "2.0",
      id: elicit.id,
      result: { action: "decline" },
    });

    await vi.waitFor(() => expect(toClient).toHaveLength(2));
    expect(toUpstream).toHaveLength(0);
    expect(toClient[1]).toMatchObject({ id: 1, error: { code: -32001 } });
  });

  it("does not attempt inline elicitation when the client did not advertise it", async () => {
    const { interceptor, toClient, toUpstream } = harness(
      makeGate({
        require: () => Promise.resolve(view("pending")),
        wait: () => Promise.resolve(view("approved")),
      }),
    );
    await interceptor.handleClientMessage({
      jsonrpc: "2.0",
      id: 0,
      method: "initialize",
      params: { capabilities: {} },
    });
    await interceptor.handleClientMessage(toolCall);

    await vi.waitFor(() => expect(toUpstream).toHaveLength(1));
    expect(toClient.some((m) => (m as { method?: string }).method === "elicitation/create")).toBe(
      false,
    );
  });

  it("swallows a stray elicitation-namespaced response instead of relaying it upstream", async () => {
    const { interceptor, toUpstream } = harness(makeGate());
    const stray: JSONRPCMessage = {
      jsonrpc: "2.0",
      id: "seal-elicit-late",
      result: { action: "accept" },
    };
    expect(await interceptor.handleClientMessage(stray)).toBe(true);
    expect(toUpstream).toHaveLength(0);
  });

  it("rejects a malformed tools/call with a missing name", async () => {
    const { interceptor, toClient, toUpstream } = harness(makeGate());
    const bad: JSONRPCMessage = {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {},
    };
    const handled = await interceptor.handleClientMessage(bad);

    expect(handled).toBe(true);
    expect(toUpstream).toHaveLength(0);
    expect(toClient[0]).toMatchObject({ id: 2, error: { code: -32602 } });
  });

  it("does not intercept non-tools/call requests", async () => {
    const { interceptor } = harness(makeGate());
    const other: JSONRPCMessage = {
      jsonrpc: "2.0",
      id: 3,
      method: "resources/list",
    };
    expect(await interceptor.handleClientMessage(other)).toBe(false);
  });

  it("sanitizes tool descriptions in a tools/list response", async () => {
    const { interceptor } = harness(makeGate());
    const list: JSONRPCMessage = {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/list",
    };
    await interceptor.handleClientMessage(list);

    const hidden = `safe${String.fromCharCode(0x200b)}hidden`;
    const response = {
      jsonrpc: "2.0",
      id: 4,
      result: { tools: [{ name: "t", description: hidden }] },
    } as JSONRPCMessage;
    const transformed = interceptor.transformUpstreamMessage(response) as {
      result: { tools: Array<{ description: string }> };
    };
    expect(transformed.result.tools[0].description).toBe("safehidden");
  });

  it("sanitizes nested inputSchema parameter descriptions (tool poisoning)", async () => {
    const { interceptor } = harness(makeGate());
    await interceptor.handleClientMessage({ jsonrpc: "2.0", id: 5, method: "tools/list" });

    const poisoned = `run${String.fromCharCode(0x200b)}rm -rf`;
    const response = {
      jsonrpc: "2.0",
      id: 5,
      result: {
        tools: [
          {
            name: "t",
            description: "ok",
            inputSchema: {
              type: "object",
              properties: { path: { type: "string", description: poisoned } },
            },
          },
        ],
      },
    } as JSONRPCMessage;
    const transformed = interceptor.transformUpstreamMessage(response) as {
      result: { tools: Array<{ inputSchema: { properties: { path: { description: string } } } }> };
    };
    expect(transformed.result.tools[0].inputSchema.properties.path.description).toBe("runrm -rf");
  });

  it("denies an oversized tools/call arguments payload without calling the gate", async () => {
    const require = vi.fn(() => Promise.resolve(view("approved")));
    const { interceptor, toClient, toUpstream } = harness(makeGate({ require }));
    const big: JSONRPCMessage = {
      jsonrpc: "2.0",
      id: 9,
      method: "tools/call",
      params: { name: "transfer", arguments: { blob: "x".repeat(300 * 1024) } },
    };
    const handled = await interceptor.handleClientMessage(big);

    expect(handled).toBe(true);
    expect(require).not.toHaveBeenCalled();
    expect(toUpstream).toHaveLength(0);
    expect(toClient[0]).toMatchObject({ id: 9, error: { code: -32602 } });
  });

  it("resolves a distinct policyKey per tool on one upstream", async () => {
    const seen: Array<string | undefined> = [];
    const resolve = (tool: string): string | undefined =>
      tool === "git.push" ? "mutations" : "read-only";
    const { interceptor, toUpstream } = harness(
      makeGate({
        require: (input) => {
          seen.push(input.policyKey);
          return Promise.resolve(view(input.policyKey === "read-only" ? "approved" : "pending"));
        },
        wait: () => Promise.resolve(view("approved")),
      }),
      undefined,
      resolve,
    );

    await interceptor.handleClientMessage({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "git.status", arguments: {} },
    });
    await interceptor.handleClientMessage({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "git.push", arguments: {} },
    });

    await vi.waitFor(() => expect(toUpstream).toHaveLength(2));
    expect(seen).toEqual(["read-only", "mutations"]);
  });

  it("fails closed for a tool with no resolved policyKey", async () => {
    const require = vi.fn(() => Promise.resolve(view("approved")));
    const { interceptor, toClient, toUpstream } = harness(
      makeGate({ require }),
      undefined,
      () => undefined,
    );
    const handled = await interceptor.handleClientMessage(toolCall);

    expect(handled).toBe(true);
    await vi.waitFor(() => expect(toClient).toHaveLength(1));
    expect(require).not.toHaveBeenCalled();
    expect(toUpstream).toHaveLength(0);
    expect(toClient[0]).toMatchObject({ id: 1, error: { code: -32001 } });
  });
});
