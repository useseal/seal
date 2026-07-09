import { fileURLToPath } from "node:url";

import { createGate } from "@sentinel/sdk";

import { createHttpProxy } from "./server/http.js";
import { runStdioProxy, type ProxyPolicy } from "./server/stdio.js";
import type { UpstreamSpec } from "./transports/upstream.js";

export const MCP_PROXY_PACKAGE = "@sentinel/mcp-proxy" as const;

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
export { DEFAULT_ASYNC_MODE, pendingResult, type AsyncMode } from "./approval/async.js";
export { applyDecision } from "./approval/resume.js";

function asyncModeFromEnv(): "hold" | "pending" | undefined {
  const mode = process.env.SENTINEL_ASYNC_MODE;
  if (mode === "hold" || mode === "pending") return mode;
  return undefined;
}

function policyFromEnv(): ProxyPolicy | undefined {
  const baseUrl = process.env.SENTINEL_API_URL;
  const apiKey = process.env.SENTINEL_API_KEY;
  const policyKey = process.env.SENTINEL_POLICY_KEY;
  if (!baseUrl || !apiKey || !policyKey) return undefined;
  const asyncMode = asyncModeFromEnv();
  return {
    gate: createGate({ baseUrl, apiKey }),
    policyKey,
    ...(asyncMode !== undefined ? { asyncMode } : {}),
  };
}

interface CliArgs {
  spec: UpstreamSpec;
  port: number | undefined;
}

function parseArgs(argv: readonly string[]): CliArgs {
  let command: string | undefined;
  const args: string[] = [];
  let url: string | undefined;
  let port: number | undefined;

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
    else if (arg === "--port") {
      port = Number.parseInt(next(), 10);
      if (Number.isNaN(port)) throw new Error("--port must be a number");
    } else throw new Error(`Unknown argument: ${arg}`);
  }

  if (url) return { spec: { transport: "http", url }, port };
  if (command) return { spec: { transport: "stdio", command, args }, port };
  throw new Error(
    "Provide --upstream-url <url> or --upstream-command <cmd> [--upstream-arg <a> ...]",
  );
}

function describe(spec: UpstreamSpec): string {
  return spec.transport === "http"
    ? spec.url
    : `${spec.command} ${(spec.args ?? []).join(" ")}`.trim();
}

async function main(argv: readonly string[]): Promise<void> {
  const { spec, port } = parseArgs(argv);
  const onError = (error: Error): void => console.error(`[${MCP_PROXY_PACKAGE}]`, error.message);
  const policy = policyFromEnv();
  const mode = policy ? `gating tools/call via ${policy.policyKey}` : "relay only (no policy)";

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

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    console.error(`[${MCP_PROXY_PACKAGE}]`, error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
