import { describe, expect, it } from "vitest";

import { ProxyUpstreamInput, SealProxyConfig } from "./proxy-config.js";

describe("SealProxyConfig", () => {
  it("defaults apiKeyEnv and accepts a minimal stdio upstream", () => {
    const parsed = SealProxyConfig.safeParse({
      seal: { apiUrl: "https://api.example.com" },
      upstreams: [{ name: "git", transport: "stdio", command: "git-mcp", policyKey: "default" }],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.seal.apiKeyEnv).toBe("SEAL_API_KEY");
  });

  it("rejects an empty upstreams list", () => {
    expect(
      SealProxyConfig.safeParse({
        seal: { apiUrl: "https://api.example.com" },
        upstreams: [],
      }).success,
    ).toBe(false);
  });

  it("rejects an http upstream without a url", () => {
    expect(
      SealProxyConfig.safeParse({
        seal: { apiUrl: "https://api.example.com" },
        upstreams: [{ name: "x", transport: "http", policyKey: "p" }],
      }).success,
    ).toBe(false);
  });

  it("rejects an unknown transport", () => {
    expect(
      SealProxyConfig.safeParse({
        seal: { apiUrl: "https://api.example.com" },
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
