import { describe, expect, it } from "vitest";

import { ProxyUpstreamInput, SentinelProxyConfig } from "./proxy-config.js";

describe("SentinelProxyConfig", () => {
  it("defaults apiKeyEnv and accepts a minimal stdio upstream", () => {
    const parsed = SentinelProxyConfig.safeParse({
      sentinel: { apiUrl: "https://api.example.com" },
      upstreams: [{ name: "git", transport: "stdio", command: "git-mcp", policyKey: "default" }],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.sentinel.apiKeyEnv).toBe("SENTINEL_API_KEY");
  });

  it("rejects an empty upstreams list", () => {
    expect(
      SentinelProxyConfig.safeParse({
        sentinel: { apiUrl: "https://api.example.com" },
        upstreams: [],
      }).success,
    ).toBe(false);
  });

  it("rejects an http upstream without a url", () => {
    expect(
      SentinelProxyConfig.safeParse({
        sentinel: { apiUrl: "https://api.example.com" },
        upstreams: [{ name: "x", transport: "http", policyKey: "p" }],
      }).success,
    ).toBe(false);
  });

  it("rejects an unknown transport", () => {
    expect(
      SentinelProxyConfig.safeParse({
        sentinel: { apiUrl: "https://api.example.com" },
        upstreams: [{ name: "x", transport: "ws", url: "https://x", policyKey: "p" }],
      }).success,
    ).toBe(false);
  });
});

describe("ProxyUpstreamInput", () => {
  it("trims and requires all fields", () => {
    const parsed = ProxyUpstreamInput.safeParse({
      name: "  github  ",
      transport: "stdio",
      target: "git-mcp",
      policyKey: "default",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.name).toBe("github");
  });

  it("rejects a blank name", () => {
    expect(
      ProxyUpstreamInput.safeParse({
        name: "   ",
        transport: "stdio",
        target: "x",
        policyKey: "p",
      }).success,
    ).toBe(false);
  });
});
