import { describe, expect, it } from "vitest";

import { ProxyUpstreamInput, resolvePolicyKey, SealProxyConfig } from "./proxy-config.js";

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

describe("per-tool policyKey", () => {
  const upstream = (policyKey: unknown) => ({
    seal: { apiUrl: "https://api.example.com" },
    upstreams: [{ name: "git", transport: "stdio", command: "git-mcp", policyKey }],
  });

  it("accepts a map with default and overrides", () => {
    expect(
      SealProxyConfig.safeParse(upstream({ default: "read", overrides: { "git.push": "mut" } }))
        .success,
    ).toBe(true);
  });

  it("accepts an overrides-only map without a default", () => {
    expect(SealProxyConfig.safeParse(upstream({ overrides: { "git.push": "mut" } })).success).toBe(
      true,
    );
  });

  it("rejects a map with neither a default nor any override", () => {
    expect(SealProxyConfig.safeParse(upstream({ overrides: {} })).success).toBe(false);
    expect(SealProxyConfig.safeParse(upstream({})).success).toBe(false);
  });

  it("resolves an override, then the default, then undefined (fail closed)", () => {
    const spec = { default: "read", overrides: { "git.push": "mut" } };
    expect(resolvePolicyKey(spec, "git.push")).toBe("mut");
    expect(resolvePolicyKey(spec, "git.status")).toBe("read");
    expect(resolvePolicyKey({ overrides: { "git.push": "mut" } }, "git.status")).toBeUndefined();
    expect(resolvePolicyKey("flat", "anything")).toBe("flat");
  });

  it("fails closed for a prototype-named tool instead of resolving the prototype", () => {
    expect(resolvePolicyKey({ overrides: { real: "p" } }, "__proto__")).toBeUndefined();
    expect(resolvePolicyKey({ overrides: { real: "p" } }, "constructor")).toBeUndefined();
  });
});
