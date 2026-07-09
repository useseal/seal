import { describe, expect, it } from "vitest";

import {
  createHttpProxy,
  createUpstreamTransport,
  MCP_PROXY_PACKAGE,
  runStdioProxy,
} from "./index.js";

describe("@sentinel/mcp-proxy exports", () => {
  it("exposes its package name", () => {
    expect(MCP_PROXY_PACKAGE).toBe("@sentinel/mcp-proxy");
  });

  it("exposes the proxy entry points", () => {
    expect(typeof runStdioProxy).toBe("function");
    expect(typeof createHttpProxy).toBe("function");
    expect(typeof createUpstreamTransport).toBe("function");
  });
});
