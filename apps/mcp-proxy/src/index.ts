import { fileURLToPath } from "node:url";

import { createGate } from "@seal-dev/sdk";

import { verifyAuditLog } from "./audit/jsonl.js";
import { findConfigPath, loadAndResolve, type ResolvedRun } from "./config/load.js";
import { createHttpProxy } from "./server/http.js";
import { runStdioProxy, type ProxyPolicy } from "./server/stdio.js";
import type { UpstreamSpec } from "./transports/upstream.js";

export const MCP_PROXY_PACKAGE = "@seal-dev/mcp-proxy" as const;

export { ProxySession, type ProxySessionOptions } from "./proxy/session.js";
export { pump } from "./proxy/relay.js";
export { createUpstreamTransport, type UpstreamSpec } from "./transports/upstream.js";
export { runStdioProxy, type ProxyPolicy, type RunProxyOptions } from "./server/stdio.js";
export { createHttpProxy, type HttpProxyOptions } from "./server/http.js";
export {
  createToolsCallInterceptor,
  type ApprovalGate,
  type Interceptor,
} from "./interceptor/tools-call.js";
export {
  createLocalGate,
  DEFAULT_LOCAL_TTL_SECONDS,
  LocalGateError,
  type LocalApproval,
  type LocalGate,
  type LocalGateOptions,
} from "./gate/local.js";
export { DEFAULT_ASYNC_MODE, pendingResult, type AsyncMode } from "./approval/async.js";
export { applyDecision } from "./approval/resume.js";
export {
  createTerminalDecider,
  openControllingTerminal,
  sanitizeForTerminal,
  NO_TTY_MESSAGE,
  type Decider,
  type TerminalIo,
} from "./approval/terminal.js";
export {
  createLocalAuditLog,
  parseAuditLog,
  readAuditLog,
  verifyAuditLog,
  LOCAL_ACTOR,
  LOCAL_ORG_ID,
  type AppendInput,
  type LocalAuditLog,
  type LocalAuditRecord,
} from "./audit/jsonl.js";
export { recordToAuditLog } from "./audit/record.js";
export { defineConfig } from "./config/define.js";
export {
  buildGate,
  findConfigPath,
  loadProxyConfig,
  resolveRun,
  loadAndResolve,
  type BuiltGate,
  type GateDeps,
  type LocalGateDeps,
  type ResolvedRun,
} from "./config/load.js";

function asyncModeFromEnv(): "hold" | "pending" | undefined {
  const mode = process.env.SEAL_ASYNC_MODE;
  if (mode === "hold" || mode === "pending") return mode;
  return undefined;
}

function policyFromEnv(): ProxyPolicy | undefined {
  const baseUrl = process.env.SEAL_API_URL;
  const apiKey = process.env.SEAL_API_KEY;
  const policyKey = process.env.SEAL_POLICY_KEY;
  if (!baseUrl || !apiKey || !policyKey) return undefined;
  const asyncMode = asyncModeFromEnv();
  return {
    gate: createGate({ baseUrl, apiKey }),
    policyKey,
    ...(asyncMode !== undefined ? { asyncMode } : {}),
  };
}

interface CliArgs {
  spec: UpstreamSpec | undefined;
  port: number | undefined;
  configPath: string | undefined;
  upstreamName: string | undefined;
  verifyPath: string | undefined;
}

function parseArgs(argv: readonly string[]): CliArgs {
  let command: string | undefined;
  const args: string[] = [];
  let url: string | undefined;
  let port: number | undefined;
  let configPath: string | undefined;
  let upstreamName: string | undefined;
  let verifyPath: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = (): string => {
      const value = argv[i + 1];
      if (value === undefined) throw new Error(`Missing value for ${arg}`);
      i += 1;
      return value;
    };
    if (arg === "--upstream-command") command = next();
    else if (arg === "--upstream-arg") args.push(next());
    else if (arg === "--upstream-url") url = next();
    else if (arg === "--config") configPath = next();
    else if (arg === "--upstream") upstreamName = next();
    else if (arg === "--verify") verifyPath = next();
    else if (arg === "--port") {
      port = Number.parseInt(next(), 10);
      if (Number.isNaN(port)) throw new Error("--port must be a number");
    } else throw new Error(`Unknown argument: ${arg}`);
  }

  const spec: UpstreamSpec | undefined = url
    ? { transport: "http", url }
    : command
      ? { transport: "stdio", command, args }
      : undefined;
  return { spec, port, configPath, upstreamName, verifyPath };
}

async function verifyCommand(path: string): Promise<void> {
  const result = await verifyAuditLog(path);
  if (result.intact) {
    console.error(`[${MCP_PROXY_PACKAGE}] audit chain intact — ${result.count} events in ${path}`);
    return;
  }
  throw new Error(
    `audit chain broken at seq ${result.firstBrokenSeq ?? "?"} of ${result.count} in ${path}`,
  );
}

function describe(spec: UpstreamSpec): string {
  return spec.transport === "http"
    ? spec.url
    : `${spec.command} ${(spec.args ?? []).join(" ")}`.trim();
}

async function run(
  spec: UpstreamSpec,
  port: number | undefined,
  policy: ProxyPolicy | undefined,
  onError: (error: Error) => void,
): Promise<void> {
  const describePolicy = (key: ProxyPolicy["policyKey"]): string =>
    typeof key === "string" ? key : "per-tool policy map";
  const mode = policy
    ? `gating tools/call via ${describePolicy(policy.policyKey)}`
    : "relay only (no policy)";
  if (port !== undefined) {
    createHttpProxy({ spec, port, policy, onError });
    console.error(
      `[${MCP_PROXY_PACKAGE}] listening on :${port}, ${mode}, proxying ${describe(spec)}`,
    );
    return;
  }
  await runStdioProxy(spec, { policy, onError });
  console.error(`[${MCP_PROXY_PACKAGE}] stdio proxy, ${mode}, for ${describe(spec)}`);
}

async function main(argv: readonly string[]): Promise<void> {
  const cli = parseArgs(argv);
  if (cli.verifyPath) {
    await verifyCommand(cli.verifyPath);
    return;
  }
  const onError = (error: Error): void => console.error(`[${MCP_PROXY_PACKAGE}]`, error.message);

  const configPath = cli.configPath ?? (await findConfigPath(process.cwd()));
  if (configPath) {
    const resolved = await loadAndResolve(configPath, cli.upstreamName);
    if (!resolved.ok) throw new Error(resolved.error.message);
    const { spec, policy, port, upstreamName, mode, auditPath }: ResolvedRun = resolved.value;
    const where = auditPath ? `, audit ${auditPath}` : "";
    console.error(
      `[${MCP_PROXY_PACKAGE}] ${mode} mode, config ${configPath}, upstream ${upstreamName}${where}`,
    );
    await run(spec, cli.port ?? port, policy, onError);
    return;
  }

  if (!cli.spec) {
    throw new Error(
      "Provide a seal.config.* file, or --upstream-url <url> / --upstream-command <cmd>",
    );
  }
  await run(cli.spec, cli.port, policyFromEnv(), onError);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    console.error(`[${MCP_PROXY_PACKAGE}]`, error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
