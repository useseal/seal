import { access, readFile } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { createGate } from "@seal-dev/sdk";
import {
  DEFAULT_LOCAL_AUDIT_PATH,
  err,
  ok,
  SealProxyConfig,
  validationError,
  type DomainError,
  type ProxyUpstreamConfig,
  type Result,
  type SealProxyConfig as SealProxyConfigType,
} from "@seal-dev/shared";

import {
  createTerminalDecider,
  NO_TTY_MESSAGE,
  openControllingTerminal,
  type Decider,
  type TerminalIo,
} from "../approval/terminal.js";
import { createLocalAuditLog } from "../audit/jsonl.js";
import { recordToAuditLog } from "../audit/record.js";
import { createLocalGate } from "../gate/local.js";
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
  readonly mode: "local" | "cloud";
  readonly auditPath: string | undefined;
  readonly close: () => void;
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

function buildCloudGate(
  config: SealProxyConfigType,
  env: NodeJS.ProcessEnv,
  warn: (message: string) => void,
): Result<BuiltGate, DomainError> {
  const seal = config.seal;
  if (!seal) return err(validationError('mode "cloud" requires a `seal` block'));
  // Switching a local config to cloud is meant to be one added block, so a leftover
  // policies map is tolerated — but never silently: in cloud mode policies live in the
  // dashboard, and a stale local copy is exactly the sort of thing an operator assumes
  // is still in force.
  if (config.policies && Object.keys(config.policies).length > 0) {
    warn(
      "cloud mode ignores the local `policies` map — policies come from the dashboard; remove it from the config to avoid confusion",
    );
  }
  const apiKey = env[seal.apiKeyEnv];
  if (!apiKey) return err(validationError(`Missing env var ${seal.apiKeyEnv} (seal API key)`));
  return ok({
    gate: createGate({ baseUrl: seal.apiUrl, apiKey }),
    auditPath: undefined,
    close: () => undefined,
  });
}

export interface LocalGateDeps {
  openTerminal?: () => TerminalIo | undefined;
  onError?: (error: Error) => void;
  onWarn?: (message: string) => void;
}

function buildLocalGate(
  config: SealProxyConfigType,
  deps: LocalGateDeps = {},
): Result<BuiltGate, DomainError> {
  const policies = config.policies ?? {};
  if (Object.keys(policies).length === 0) {
    return err(
      validationError(
        'mode "local" needs a `policies` map — without one every tool call fails closed',
      ),
    );
  }

  // No terminal means nothing can answer a pending approval, and the proxy would gate
  // every call until it expired. Say so at startup instead of hanging at the first call.
  const openTerminal = deps.openTerminal ?? openControllingTerminal;
  const terminal = openTerminal();
  if (!terminal) return err(validationError(NO_TTY_MESSAGE));

  const auditPath = config.auditPath ?? DEFAULT_LOCAL_AUDIT_PATH;
  const log = createLocalAuditLog({ path: auditPath });
  const onError = deps.onError ?? (() => undefined);
  const decider: Decider = createTerminalDecider(terminal);

  return ok({
    gate: createLocalGate({ policies, decider, onEvent: recordToAuditLog(log, onError) }),
    auditPath,
    close: () => terminal.close(),
  });
}

export function buildGate(
  config: SealProxyConfigType,
  env: NodeJS.ProcessEnv = process.env,
  deps: LocalGateDeps = {},
): Result<BuiltGate, DomainError> {
  const warn = deps.onWarn ?? ((message: string) => console.error(`[seal] ${message}`));
  return config.mode === "cloud" ? buildCloudGate(config, env, warn) : buildLocalGate(config, deps);
}

export interface GateDeps {
  buildGate(config: SealProxyConfigType): Result<BuiltGate, DomainError>;
}

export interface BuiltGate {
  readonly gate: ProxyPolicy["gate"];
  readonly auditPath: string | undefined;
  readonly close: () => void;
}

export function resolveRun(
  config: SealProxyConfigType,
  upstreamName: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
  deps: GateDeps = { buildGate: (c) => buildGate(c, env) },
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

  const spec = buildSpec(upstream, env);
  if (!spec.ok) return spec;

  const gate = deps.buildGate(config);
  if (!gate.ok) return gate;

  const policy: ProxyPolicy = {
    gate: gate.value.gate,
    policyKey: upstream.policyKey,
    ...(config.asyncMode !== undefined ? { asyncMode: config.asyncMode } : {}),
  };

  return ok({
    spec: spec.value,
    policy,
    port: config.port,
    upstreamName: upstream.name,
    mode: config.mode,
    auditPath: gate.value.auditPath,
    close: gate.value.close,
  });
}

export async function loadAndResolve(
  configPath: string,
  upstreamName: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
  deps?: GateDeps,
): Promise<Result<ResolvedRun, DomainError>> {
  const path = isAbsolute(configPath) ? configPath : resolve(process.cwd(), configPath);
  const config = await loadProxyConfig(path);
  if (!config.ok) return config;
  return resolveRun(config.value, upstreamName, env, deps);
}
