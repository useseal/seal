import { describe, expect, it } from "vitest";

import { MCP_PROXY_PACKAGE } from "./index.js";

describe("@sentinel/mcp-proxy smoke", () => {
  it("exposes its package name", () => {
    expect(MCP_PROXY_PACKAGE).toBe("@sentinel/mcp-proxy");
  });
});
