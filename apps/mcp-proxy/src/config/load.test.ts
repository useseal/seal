import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { SealProxyConfig, type SealProxyConfig as Config } from "@seal-dev/shared";
import { describe, expect, it } from "vitest";

import { findConfigPath, loadProxyConfig, resolveRun } from "./load.js";

function parse(raw: unknown): Config {
  const p = SealProxyConfig.safeParse(raw);
  if (!p.success) throw new Error("fixture invalid");
  return p.data;
}

const stdioConfig = (): Config =>
  parse({
    seal: { apiUrl: "https://api.example.com", apiKeyEnv: "SEAL_KEY" },
    upstreams: [{ name: "git", transport: "stdio", command: "git-mcp", policyKey: "default" }],
  });

describe("resolveRun", () => {
  it("resolves a single stdio upstream with the api key from env", () => {
    const res = resolveRun(stdioConfig(), undefined, { SEAL_KEY: "sk_live" });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.spec.transport).toBe("stdio");
    expect(res.value.policy.policyKey).toBe("default");
    expect(res.value.upstreamName).toBe("git");
  });

  it("carries a per-tool policyKey map through to the resolved policy", () => {
    const config = parse({
      seal: { apiUrl: "https://api.example.com", apiKeyEnv: "SEAL_KEY" },
      upstreams: [
        {
          name: "git",
          transport: "stdio",
          command: "git-mcp",
          policyKey: { default: "read-only", overrides: { "git.push": "mutations" } },
        },
      ],
    });
    const res = resolveRun(config, undefined, { SEAL_KEY: "sk_live" });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.policy.policyKey).toEqual({
      default: "read-only",
      overrides: { "git.push": "mutations" },
    });
  });

  it("fails closed when the api key env var is missing", () => {
    const res = resolveRun(stdioConfig(), undefined, {});
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.kind).toBe("validation");
  });

  it("fails closed when a passthrough env var is missing", () => {
    const config = parse({
      seal: { apiUrl: "https://api.example.com", apiKeyEnv: "SEAL_KEY" },
      upstreams: [
        {
          name: "git",
          transport: "stdio",
          command: "git-mcp",
          policyKey: "default",
          envPassthrough: ["GITHUB_TOKEN"],
        },
      ],
    });
    const res = resolveRun(config, undefined, { SEAL_KEY: "sk_live" });
    expect(res.ok).toBe(false);
  });

  it("forwards passthrough env when present", () => {
    const config = parse({
      seal: { apiUrl: "https://api.example.com", apiKeyEnv: "SEAL_KEY" },
      upstreams: [
        {
          name: "git",
          transport: "stdio",
          command: "git-mcp",
          policyKey: "default",
          envPassthrough: ["GITHUB_TOKEN"],
        },
      ],
    });
    const res = resolveRun(config, undefined, { SEAL_KEY: "sk", GITHUB_TOKEN: "ght" });
    expect(res.ok).toBe(true);
    if (!res.ok || res.value.spec.transport !== "stdio") return;
    expect(res.value.spec.env).toEqual({ GITHUB_TOKEN: "ght" });
  });

  const httpAuthConfig = (): Config =>
    parse({
      seal: { apiUrl: "https://api.example.com", apiKeyEnv: "SEAL_KEY" },
      upstreams: [
        {
          name: "api",
          transport: "http",
          url: "https://upstream.example.com/mcp",
          policyKey: "default",
          auth: { header: "authorization", valueEnv: "UPSTREAM_TOKEN" },
        },
      ],
    });

  it("fails closed for http upstream auth env missing", () => {
    const res = resolveRun(httpAuthConfig(), undefined, { SEAL_KEY: "sk" });
    expect(res.ok).toBe(false);
  });

  it("attaches the resolved auth header to the http spec", () => {
    const res = resolveRun(httpAuthConfig(), undefined, {
      SEAL_KEY: "sk",
      UPSTREAM_TOKEN: "Bearer xyz",
    });
    expect(res.ok).toBe(true);
    if (!res.ok || res.value.spec.transport !== "http") return;
    expect(res.value.spec.headers).toEqual({ authorization: "Bearer xyz" });
  });

  it("requires an explicit name when multiple upstreams exist", () => {
    const config = parse({
      seal: { apiUrl: "https://api.example.com", apiKeyEnv: "SEAL_KEY" },
      upstreams: [
        { name: "a", transport: "stdio", command: "a", policyKey: "p" },
        { name: "b", transport: "stdio", command: "b", policyKey: "p" },
      ],
    });
    expect(resolveRun(config, undefined, { SEAL_KEY: "sk" }).ok).toBe(false);
    expect(resolveRun(config, "b", { SEAL_KEY: "sk" }).ok).toBe(true);
    expect(resolveRun(config, "missing", { SEAL_KEY: "sk" }).ok).toBe(false);
  });
});

describe("loadProxyConfig", () => {
  it("loads and validates a json config", async () => {
    const dir = await mkdtemp(join(tmpdir(), "seal-cfg-"));
    const path = join(dir, "seal.config.json");
    await writeFile(
      path,
      JSON.stringify({
        seal: { apiUrl: "https://api.example.com" },
        upstreams: [{ name: "git", transport: "stdio", command: "git-mcp", policyKey: "default" }],
      }),
    );
    const res = await loadProxyConfig(path);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.seal.apiKeyEnv).toBe("SEAL_API_KEY");
    expect(await findConfigPath(dir)).toBe(path);
  });

  it("fails closed on a malformed json config", async () => {
    const dir = await mkdtemp(join(tmpdir(), "seal-cfg-"));
    const path = join(dir, "seal.config.json");
    await writeFile(path, JSON.stringify({ upstreams: [] }));
    const res = await loadProxyConfig(path);
    expect(res.ok).toBe(false);
  });
});
