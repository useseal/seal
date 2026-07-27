import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";

import { SealProxyConfig, type SealProxyConfig as Config } from "@seal-dev/shared";
import { describe, expect, it } from "vitest";

import { NO_TTY_MESSAGE, type TerminalIo } from "../approval/terminal.js";

import { buildGate, findConfigPath, loadProxyConfig, resolveRun } from "./load.js";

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

describe("local mode", () => {
  const requirePolicy = {
    match: {},
    rules: [{ when: [], then: "require_approval" }],
    approvers: { channel: "dashboard", timeoutSeconds: 60 },
  };

  const localRaw = (overrides: Record<string, unknown> = {}) => ({
    policies: { default: requirePolicy },
    upstreams: [{ name: "git", transport: "stdio", command: "git-mcp", policyKey: "default" }],
    ...overrides,
  });

  function fakeTerminal(): TerminalIo & { closed: () => boolean } {
    let closed = false;
    return {
      input: new PassThrough(),
      output: new PassThrough(),
      close: () => {
        closed = true;
      },
      closed: () => closed,
    };
  }

  it("infers local mode when the config declares no seal block", () => {
    expect(parse(localRaw()).mode).toBe("local");
  });

  it("infers cloud mode when a seal block is present", () => {
    expect(stdioConfig().mode).toBe("cloud");
  });

  it("builds a local gate with no api key in the environment", () => {
    const terminal = fakeTerminal();
    const res = resolveRun(
      parse(localRaw()),
      undefined,
      {},
      {
        buildGate: (c) => buildGate(c, {}, { openTerminal: () => terminal }),
      },
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.mode).toBe("local");
    expect(res.value.auditPath).toBe("seal-audit.jsonl");
    res.value.close();
    expect(terminal.closed()).toBe(true);
  });

  it("honours a configured audit path", () => {
    const res = buildGate(
      parse(localRaw({ auditPath: "trail.jsonl" })),
      {},
      {
        openTerminal: fakeTerminal,
      },
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.auditPath).toBe("trail.jsonl");
  });

  it("refuses local mode without policies", () => {
    const res = buildGate(
      parse({ upstreams: localRaw().upstreams }),
      {},
      { openTerminal: fakeTerminal },
    );

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.message).toContain("policies");
  });

  it("refuses local mode when there is no controlling terminal", () => {
    const res = buildGate(parse(localRaw()), {}, { openTerminal: () => undefined });

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.message).toBe(NO_TTY_MESSAGE);
  });

  it("rejects a config that mixes local mode with a seal block", () => {
    const parsed = SealProxyConfig.safeParse(
      localRaw({ mode: "local", seal: { apiUrl: "https://api.example.com" } }),
    );
    expect(parsed.success).toBe(false);
  });

  it("rejects cloud mode without a seal block", () => {
    const parsed = SealProxyConfig.safeParse(localRaw({ mode: "cloud" }));
    expect(parsed.success).toBe(false);
  });
});

describe("switching modes", () => {
  const upstreams = [{ name: "git", transport: "stdio", command: "git-mcp", policyKey: "default" }];
  const policies = {
    default: {
      match: {},
      rules: [{ when: [], then: "require_approval" }],
      approvers: { channel: "dashboard", timeoutSeconds: 60 },
    },
  };

  it("turns a local config into a cloud one by adding the seal block alone", () => {
    const local = parse({ policies, upstreams });
    const cloud = parse({
      policies,
      upstreams,
      seal: { apiUrl: "https://api.example.com", apiKeyEnv: "SEAL_KEY" },
    });

    expect(local.mode).toBe("local");
    expect(cloud.mode).toBe("cloud");

    const res = buildGate(cloud, { SEAL_KEY: "sk_live" }, { onWarn: () => undefined });
    expect(res.ok).toBe(true);
  });

  it("warns that cloud mode ignores a leftover policies map", () => {
    const warnings: string[] = [];
    buildGate(
      parse({
        policies,
        upstreams,
        seal: { apiUrl: "https://api.example.com", apiKeyEnv: "SEAL_KEY" },
      }),
      { SEAL_KEY: "sk_live" },
      { onWarn: (m) => warnings.push(m) },
    );

    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("dashboard");
  });

  it("stays quiet when a cloud config carries no policies map", () => {
    const warnings: string[] = [];
    buildGate(stdioConfig(), { SEAL_KEY: "sk_live" }, { onWarn: (m) => warnings.push(m) });

    expect(warnings).toEqual([]);
  });
});
