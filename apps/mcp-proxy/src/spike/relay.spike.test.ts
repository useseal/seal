import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import {
  CallToolRequestSchema,
  CallToolResultSchema,
  CreateMessageRequestSchema,
  ElicitRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { afterEach, describe, expect, it } from "vitest";

function relay(clientFacing: Transport, upstreamFacing: Transport): void {
  clientFacing.onmessage = (msg) => void upstreamFacing.send(msg);
  upstreamFacing.onmessage = (msg) => void clientFacing.send(msg);
}

describe("spike: transparent MCP relay (server→client not dropped)", () => {
  const cleanups: Array<() => Promise<void>> = [];
  afterEach(async () => {
    for (const c of cleanups.splice(0)) await c();
  });

  async function wire(upstream: Server, clientCapabilities: Record<string, unknown>) {
    const [clientSide, proxyClientFacing] = InMemoryTransport.createLinkedPair();
    const [proxyUpstreamFacing, upstreamSide] = InMemoryTransport.createLinkedPair();

    relay(proxyClientFacing, proxyUpstreamFacing);
    await proxyClientFacing.start();
    await proxyUpstreamFacing.start();

    await upstream.connect(upstreamSide);

    const client = new Client(
      { name: "spike-client", version: "0.0.0" },
      { capabilities: clientCapabilities },
    );
    cleanups.push(async () => {
      await client.close();
      await upstream.close();
    });
    return { client, clientSide };
  }

  it("relays elicitation/create from upstream back to the client and returns its answer", async () => {
    const upstream = new Server(
      { name: "spike-upstream", version: "0.0.0" },
      { capabilities: { tools: {} } },
    );

    upstream.setRequestHandler(CallToolRequestSchema, async () => {
      const decision = await upstream.elicitInput({
        message: "Approve wire transfer of $10,000?",
        requestedSchema: {
          type: "object",
          properties: {
            approve: { type: "boolean", title: "Approve" },
          },
        },
      });
      const approved = decision.action === "accept" && decision.content?.approve === true;
      return { content: [{ type: "text", text: approved ? "executed" : "blocked" }] };
    });

    const { client, clientSide } = await wire(upstream, { elicitation: {} });

    let sawElicitation = false;
    client.setRequestHandler(ElicitRequestSchema, (req) => {
      sawElicitation = true;
      expect(req.params.message).toContain("$10,000");
      return { action: "accept", content: { approve: true } };
    });

    await client.connect(clientSide);
    const result = await client.request(
      { method: "tools/call", params: { name: "transfer", arguments: {} } },
      CallToolResultSchema,
    );

    expect(sawElicitation).toBe(true);
    expect(result.content[0]).toMatchObject({ type: "text", text: "executed" });
  });

  it("relays sampling/createMessage from upstream back to the client", async () => {
    const upstream = new Server(
      { name: "spike-upstream", version: "0.0.0" },
      { capabilities: { tools: {} } },
    );

    upstream.setRequestHandler(CallToolRequestSchema, async () => {
      const sample = await upstream.createMessage({
        messages: [{ role: "user", content: { type: "text", text: "ping" } }],
        maxTokens: 16,
      });
      const text = sample.content.type === "text" ? sample.content.text : "";
      return { content: [{ type: "text", text }] };
    });

    const { client, clientSide } = await wire(upstream, { sampling: {} });

    let sawSampling = false;
    client.setRequestHandler(CreateMessageRequestSchema, () => {
      sawSampling = true;
      return {
        role: "assistant",
        content: { type: "text", text: "pong" },
        model: "spike-model",
      };
    });

    await client.connect(clientSide);
    const result = await client.request(
      { method: "tools/call", params: { name: "ask", arguments: {} } },
      CallToolResultSchema,
    );

    expect(sawSampling).toBe(true);
    expect(result.content[0]).toMatchObject({ type: "text", text: "pong" });
  });
});
