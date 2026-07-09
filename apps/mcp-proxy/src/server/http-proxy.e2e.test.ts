import { randomUUID } from "node:crypto";
import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import {
  CallToolRequestSchema,
  CallToolResultSchema,
  ElicitRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import type { ApprovalRequestView, DecisionInput } from "@sentinel/shared";
import { afterEach, describe, expect, it } from "vitest";

import type { ApprovalGate } from "../interceptor/tools-call.js";
import type { ProxyPolicy } from "../server/stdio.js";

import { createHttpProxy } from "./http.js";

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const port = (s.address() as AddressInfo).port;
      s.close(() => resolve(port));
    });
  });
}

function listen(server: HttpServer, port: number): Promise<void> {
  return new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
}

function view(status: ApprovalRequestView["status"]): ApprovalRequestView {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    status,
    action: "transfer",
    payload: {},
    createdAt: new Date().toISOString(),
    expiresAt: null,
  };
}

// Records the decision so the proxy forwards (accept) or denies (decline).
function fakeGate(): ApprovalGate {
  return {
    require: () => Promise.resolve(view("pending")),
    wait: () => Promise.resolve(view("approved")),
    decide: (_id: string, input: DecisionInput) =>
      Promise.resolve(view(input.verdict === "approved" ? "approved" : "rejected")),
  };
}

function buildUpstreamServer(): Server {
  const mcp = new Server({ name: "upstream", version: "0.0.0" }, { capabilities: { tools: {} } });
  mcp.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: [{ name: "transfer", description: "move money", inputSchema: { type: "object" } }],
  }));
  mcp.setRequestHandler(CallToolRequestSchema, () => ({
    content: [{ type: "text", text: "executed" }],
  }));
  return mcp;
}

describe("createHttpProxy end-to-end over HTTP", () => {
  const cleanup: Array<() => Promise<void> | void> = [];
  afterEach(async () => {
    for (const fn of cleanup.splice(0).reverse()) await fn();
  });

  async function startUpstream(): Promise<string> {
    const mcp = buildUpstreamServer();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: () => randomUUID() });
    await mcp.connect(transport);
    const http = createServer((req, res) => {
      void transport.handleRequest(req, res);
    });
    const port = await freePort();
    await listen(http, port);
    cleanup.push(() => new Promise<void>((r) => http.close(() => r())));
    cleanup.push(() => mcp.close());
    return `http://127.0.0.1:${port}/`;
  }

  async function startProxy(policy?: ProxyPolicy): Promise<number> {
    const upstreamUrl = await startUpstream();
    const port = await freePort();
    const proxy = createHttpProxy({ spec: { transport: "http", url: upstreamUrl }, port, policy });
    cleanup.push(() => new Promise<void>((r) => proxy.close(() => r())));
    return port;
  }

  function clientTransport(port: number): StreamableHTTPClientTransport {
    return new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/`));
  }

  it("lists tools through the proxy (relay only)", async () => {
    const port = await startProxy();
    const client = new Client({ name: "agent", version: "0.0.0" }, { capabilities: {} });
    cleanup.push(() => client.close());
    await client.connect(clientTransport(port));

    const tools = await client.listTools();
    expect(tools.tools.map((t) => t.name)).toEqual(["transfer"]);
  });

  it("gates a tool call inline: relays elicitation over HTTP SSE, forwards on accept", async () => {
    const port = await startProxy({ gate: fakeGate(), policyKey: "test" });
    const client = new Client(
      { name: "agent", version: "0.0.0" },
      { capabilities: { elicitation: {} } },
    );
    cleanup.push(() => client.close());
    let elicited = false;
    client.setRequestHandler(ElicitRequestSchema, () => {
      elicited = true;
      return { action: "accept" };
    });
    await client.connect(clientTransport(port));

    const result = await client.request(
      { method: "tools/call", params: { name: "transfer", arguments: {} } },
      CallToolResultSchema,
    );
    expect(elicited).toBe(true);
    expect(result.content[0]).toMatchObject({ type: "text", text: "executed" });
  });

  it("gates a tool call inline: denies when the reviewer declines", async () => {
    const port = await startProxy({ gate: fakeGate(), policyKey: "test" });
    const client = new Client(
      { name: "agent", version: "0.0.0" },
      { capabilities: { elicitation: {} } },
    );
    cleanup.push(() => client.close());
    client.setRequestHandler(ElicitRequestSchema, () => ({ action: "decline" }));
    await client.connect(clientTransport(port));

    await expect(
      client.request(
        { method: "tools/call", params: { name: "transfer", arguments: {} } },
        CallToolResultSchema,
      ),
    ).rejects.toThrow();
  });
});
