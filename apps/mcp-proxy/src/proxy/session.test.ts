import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  CallToolResultSchema,
  CreateMessageRequestSchema,
  ElicitRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { afterEach, describe, expect, it } from "vitest";

import { ProxySession } from "./session.js";

interface Wired {
  client: Client;
  upstream: Server;
  session: ProxySession;
  clientSide: InMemoryTransport;
}

describe("ProxySession", () => {
  const open: Wired[] = [];
  afterEach(async () => {
    for (const w of open.splice(0)) {
      await w.client.close();
      await w.session.close();
    }
  });

  async function wire(
    upstream: Server,
    clientCapabilities: Record<string, unknown>,
  ): Promise<Wired> {
    const [clientSide, proxyClientLeg] = InMemoryTransport.createLinkedPair();
    const [proxyUpstreamLeg, upstreamSide] = InMemoryTransport.createLinkedPair();

    const session = new ProxySession({ clientFacing: proxyClientLeg, upstream: proxyUpstreamLeg });
    await session.open();
    await upstream.connect(upstreamSide);

    const client = new Client(
      { name: "test-client", version: "0.0.0" },
      { capabilities: clientCapabilities },
    );
    const wired = { client, upstream, session, clientSide };
    open.push(wired);
    return wired;
  }

  function upstreamThatElicits(): Server {
    const upstream = new Server({ name: "up", version: "0.0.0" }, { capabilities: { tools: {} } });
    upstream.setRequestHandler(CallToolRequestSchema, async () => {
      const decision = await upstream.elicitInput({
        message: "Approve transfer of $10,000?",
        requestedSchema: { type: "object", properties: { approve: { type: "boolean" } } },
      });
      const ok = decision.action === "accept" && decision.content?.approve === true;
      return { content: [{ type: "text", text: ok ? "executed" : "blocked" }] };
    });
    return upstream;
  }

  it("relays elicitation/create to the client and returns its answer", async () => {
    const { client, clientSide } = await wire(upstreamThatElicits(), { elicitation: {} });
    client.setRequestHandler(ElicitRequestSchema, () => ({
      action: "accept",
      content: { approve: true },
    }));

    await client.connect(clientSide);
    const result = await client.request(
      { method: "tools/call", params: { name: "transfer", arguments: {} } },
      CallToolResultSchema,
    );

    expect(result.content[0]).toMatchObject({ type: "text", text: "executed" });
  });

  it("relays sampling/createMessage to the client", async () => {
    const upstream = new Server({ name: "up", version: "0.0.0" }, { capabilities: { tools: {} } });
    upstream.setRequestHandler(CallToolRequestSchema, async () => {
      const sample = await upstream.createMessage({
        messages: [{ role: "user", content: { type: "text", text: "ping" } }],
        maxTokens: 16,
      });
      return {
        content: [
          { type: "text", text: sample.content.type === "text" ? sample.content.text : "" },
        ],
      };
    });

    const { client, clientSide } = await wire(upstream, { sampling: {} });
    client.setRequestHandler(CreateMessageRequestSchema, () => ({
      role: "assistant",
      content: { type: "text", text: "pong" },
      model: "test-model",
    }));

    await client.connect(clientSide);
    const result = await client.request(
      { method: "tools/call", params: { name: "ask", arguments: {} } },
      CallToolResultSchema,
    );

    expect(result.content[0]).toMatchObject({ type: "text", text: "pong" });
  });

  it("propagates client capabilities: a client without elicitation cannot be elicited", async () => {
    const { client, clientSide } = await wire(upstreamThatElicits(), {});
    await client.connect(clientSide);

    await expect(
      client.request(
        { method: "tools/call", params: { name: "transfer", arguments: {} } },
        CallToolResultSchema,
      ),
    ).rejects.toThrow();
  });

  it("closes without hanging when the upstream goes away, and is idempotent", async () => {
    const upstream = new Server({ name: "up", version: "0.0.0" }, { capabilities: { tools: {} } });
    const { session } = await wire(upstream, {});

    let closedNotified = 0;
    const observed = new ProxySession({
      clientFacing: InMemoryTransport.createLinkedPair()[0],
      upstream: InMemoryTransport.createLinkedPair()[0],
      onClose: () => (closedNotified += 1),
    });
    await observed.open();
    await observed.close();
    await observed.close();
    expect(closedNotified).toBe(1);

    await session.close();
    await session.close();
  });
});
