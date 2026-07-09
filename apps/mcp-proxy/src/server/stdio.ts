import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { ProxySession } from "../proxy/session.js";
import { createUpstreamTransport, type UpstreamSpec } from "../transports/upstream.js";

export async function runStdioProxy(
  spec: UpstreamSpec,
  onError?: (error: Error) => void,
): Promise<ProxySession> {
  const session = new ProxySession({
    clientFacing: new StdioServerTransport(),
    upstream: createUpstreamTransport(spec),
    onError,
  });
  await session.open();
  return session;
}
