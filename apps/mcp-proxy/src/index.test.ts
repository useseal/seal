import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { describe, expect, it } from "vitest";

import { createProxyServer, MCP_PROXY_PACKAGE } from "./index.js";

describe("@sentinel/mcp-proxy smoke", () => {
  it("exposes its package name", () => {
    expect(MCP_PROXY_PACKAGE).toBe("@sentinel/mcp-proxy");
  });

  it("constructs a no-op MCP server", () => {
    expect(createProxyServer()).toBeInstanceOf(Server);
  });
});
