import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";

export type UpstreamSpec =
  | {
      transport: "stdio";
      command: string;
      args?: string[];
      env?: Record<string, string>;
      cwd?: string;
    }
  | { transport: "http"; url: string; headers?: Record<string, string> };

export function createUpstreamTransport(spec: UpstreamSpec): Transport {
  if (spec.transport === "stdio") {
    return new StdioClientTransport({
      command: spec.command,
      ...(spec.args ? { args: spec.args } : {}),
      ...(spec.env ? { env: spec.env } : {}),
      ...(spec.cwd ? { cwd: spec.cwd } : {}),
    });
  }
  const options = spec.headers ? { requestInit: { headers: spec.headers } } : undefined;
  return new StreamableHTTPClientTransport(new URL(spec.url), options) as Transport;
}
