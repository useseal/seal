import { access, readFile } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { createGate } from "@seal-dev/sdk";
import {
  err,
  ok,
  SealProxyConfig,
  validationError,
  type DomainError,
  type ProxyUpstreamConfig,
  type Result,
  type SealProxyConfig as SealProxyConfigType,
} from "@seal-dev/shared";

import type { ProxyPolicy } from "../server/stdio.js";
import type { UpstreamSpec } from "../transports/upstream.js";

const CONFIG_BASENAMES = [
  "seal.config.ts",
  "seal.config.mts",
  "seal.config.mjs",
  "seal.config.js",
  "seal.config.cjs",
  "seal.config.json",
] as const;

export interface ResolvedRun {
  readonly spec: UpstreamSpec;
  readonly policy: ProxyPolicy;
  readonly port: number | undefined;
  readonly upstreamName: string;
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export async function findConfigPath(cwd: string): Promise<string | undefined> {
  for (const name of CONFIG_BASENAMES) {
    const candidate = resolve(cwd, name);
    if (await fileExists(candidate)) return candidate;
  }
  return undefined;
}

async function importRawConfig(path: string): Promise<unknown> {
  if (path.endsWith(".json")) {
    return JSON.parse(await readFile(path, "utf8"));
  }
  if (path.endsWith(".js") || path.endsWith(".mjs") || path.endsWith(".cjs")) {
    const mod = (await import(pathToFileURL(path).href)) as { default?: unknown };
    return mod.default ?? mod;
  }
  const { createJiti } = await import("jiti");
  const jiti = createJiti(import.meta.url);
  return jiti.import(path, { default: true });
}

export async function loadProxyConfig(
  path: string,
): Promise<Result<SealProxyConfigType, DomainError>> {
  let raw: unknown;
  try {
    raw = await importRawConfig(path);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return err(validationError(`Failed to load config at ${path}: ${message}`));
  }

  const parsed = SealProxyConfig.safeParse(raw);
  if (!parsed.success) {
    return err(validationError(`Invalid config at ${path}`, parsed.error.issues));
  }
  return ok(parsed.data);
}

function buildSpec(
  upstream: ProxyUpstreamConfig,
  env: NodeJS.ProcessEnv,
): Result<UpstreamSpec, DomainError> {
  if (upstream.transport === "stdio") {
    const forwarded: Record<string, string> = {};
    for (const name of upstream.envPassthrough ?? []) {
      const value = env[name];
      if (value === undefined) {
        return err(validationError(`Missing env var ${name} for upstream ${upstream.name}`));
      }
      forwarded[name] = value;
    }
    return ok({
      transport: "stdio",
      command: upstream.command,
      ...(upstream.args ? { args: upstream.args } : {}),
      ...(upstream.cwd ? { cwd: upstream.cwd } : {}),
      ...(upstream.envPassthrough ? { env: forwarded } : {}),
    });
  }

  if (upstream.auth) {
    const value = env[upstream.auth.valueEnv];
    if (value === undefined) {
      return err(
        validationError(`Missing env var ${upstream.auth.valueEnv} for upstream ${upstream.name}`),
      );
    }
    return ok({
      transport: "http",
      url: upstream.url,
      headers: { [upstream.auth.header]: value },
    });
  }
  return ok({ transport: "http", url: upstream.url });
}

export function resolveRun(
  config: SealProxyConfigType,
  upstreamName: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): Result<ResolvedRun, DomainError> {
  const upstream = upstreamName
    ? config.upstreams.find((u) => u.name === upstreamName)
    : config.upstreams[0];
  if (!upstream) {
    return err(validationError(`No upstream named "${upstreamName ?? ""}" in config`));
  }
  if (!upstreamName && config.upstreams.length > 1) {
    return err(
      validationError(
        `Config declares multiple upstreams; select one with --upstream <name>`,
        config.upstreams.map((u) => u.name),
      ),
    );
  }

  const apiKey = env[config.seal.apiKeyEnv];
  if (!apiKey) {
    return err(validationError(`Missing env var ${config.seal.apiKeyEnv} (seal API key)`));
  }

  const spec = buildSpec(upstream, env);
  if (!spec.ok) return spec;

  const policy: ProxyPolicy = {
    gate: createGate({ baseUrl: config.seal.apiUrl, apiKey }),
    policyKey: upstream.policyKey,
    ...(config.asyncMode !== undefined ? { asyncMode: config.asyncMode } : {}),
  };

  return ok({
    spec: spec.value,
    policy,
    port: config.port,
    upstreamName: upstream.name,
  });
}

export async function loadAndResolve(
  configPath: string,
  upstreamName: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Result<ResolvedRun, DomainError>> {
  const path = isAbsolute(configPath) ? configPath : resolve(process.cwd(), configPath);
  const config = await loadProxyConfig(path);
  if (!config.ok) return config;
  return resolveRun(config.value, upstreamName, env);
}
