import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";

import { ProxySession } from "../proxy/session.js";
import { createUpstreamTransport, type UpstreamSpec } from "../transports/upstream.js";

import { buildInterceptor, type ProxyPolicy } from "./stdio.js";

const SESSION_HEADER = "mcp-session-id";

export interface HttpProxyOptions {
  spec: UpstreamSpec;
  port: number;
  policy?: ProxyPolicy | undefined;
  onError?: ((error: Error) => void) | undefined;
}

export function createHttpProxy(options: HttpProxyOptions): Server {
  const transports = new Map<string, StreamableHTTPServerTransport>();

  // The Host header carries the port, so allowedHosts must include it or every
  // request is rejected. Loopback bind + these hosts block DNS rebinding.
  const allowedHosts = [
    `127.0.0.1:${options.port}`,
    `localhost:${options.port}`,
    `[::1]:${options.port}`,
  ];

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const sessionId = req.headers[SESSION_HEADER];
    const existing = typeof sessionId === "string" ? transports.get(sessionId) : undefined;
    if (existing) {
      await existing.handleRequest(req, res);
      return;
    }

    const transport: StreamableHTTPServerTransport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      enableDnsRebindingProtection: true,
      allowedHosts,
      onsessioninitialized: (id) => {
        transports.set(id, transport);
      },
    });
    const clientFacing = transport as Transport;
    const upstream = createUpstreamTransport(options.spec);
    const onError = options.onError ?? (() => {});
    const session = new ProxySession({
      clientFacing,
      upstream,
      interceptor: options.policy
        ? buildInterceptor(options.policy, clientFacing, upstream, onError)
        : undefined,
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

  server.listen(options.port, "127.0.0.1");
  return server;
}
