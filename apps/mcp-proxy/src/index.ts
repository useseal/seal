import { fileURLToPath } from "node:url";

import { Server } from "@modelcontextprotocol/sdk/server/index.js";

export const MCP_PROXY_PACKAGE = "@sentinel/mcp-proxy" as const;

/**
 * Construct a no-op MCP server. Declares no capabilities and registers no request
 * handlers yet — it exists so the package compiles and the server shape is reserved.
 */
export function createProxyServer(): Server {
  return new Server({ name: MCP_PROXY_PACKAGE, version: "0.0.0" }, { capabilities: {} });
}

function printUsage(): void {
  console.log(
    [
      `${MCP_PROXY_PACKAGE} — Phase 2 stub.`,
      "",
      "No proxy logic yet: dual-path approval, relay, and tools/call interception",
      "land in Phase 2 (PROJECT.md §3.2). See this package's README for the contract.",
    ].join("\n"),
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  printUsage();
}
