import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";

import { ProxySession } from "../proxy/session.js";
import { createUpstreamTransport, type UpstreamSpec } from "../transports/upstream.js";

const SESSION_HEADER = "mcp-session-id";

export interface HttpProxyOptions {
  spec: UpstreamSpec;
  port: number;
  onError?: (error: Error) => void;
}

export function createHttpProxy(options: HttpProxyOptions): Server {
  const transports = new Map<string, StreamableHTTPServerTransport>();

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const sessionId = req.headers[SESSION_HEADER];
    const existing = typeof sessionId === "string" ? transports.get(sessionId) : undefined;
    if (existing) {
      await existing.handleRequest(req, res);
      return;
    }

    const transport: StreamableHTTPServerTransport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      onsessioninitialized: (id) => {
        transports.set(id, transport);
      },
    });
    const session = new ProxySession({
      clientFacing: transport as Transport,
      upstream: createUpstreamTransport(options.spec),
      onError: options.onError,
      onClose: () => {
        if (transport.sessionId) transports.delete(transport.sessionId);
      },
    });
    await session.open();
    await transport.handleRequest(req, res);
    if (transport.sessionId === undefined) await session.close();
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((error: unknown) => {
      options.onError?.(error instanceof Error ? error : new Error(String(error)));
      if (!res.headersSent) res.writeHead(500).end();
    });
  });

  server.listen(options.port);
  return server;
}
