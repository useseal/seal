import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { resolvePolicyKey, type PolicyKeySpec } from "@seal-dev/shared";

import type { AsyncMode } from "../approval/async.js";
import {
  createToolsCallInterceptor,
  type ApprovalGate,
  type Interceptor,
} from "../interceptor/tools-call.js";
import { ProxySession } from "../proxy/session.js";
import { createUpstreamTransport, type UpstreamSpec } from "../transports/upstream.js";

export interface ProxyPolicy {
  gate: ApprovalGate;
  policyKey: PolicyKeySpec;
  asyncMode?: AsyncMode;
}

export interface RunProxyOptions {
  policy?: ProxyPolicy | undefined;
  onError?: ((error: Error) => void) | undefined;
}

export function buildInterceptor(
  policy: ProxyPolicy,
  clientFacing: Transport,
  upstream: Transport,
  onError: (error: Error) => void,
): Interceptor {
  return createToolsCallInterceptor({
    gate: policy.gate,
    resolvePolicyKey: (toolName) => resolvePolicyKey(policy.policyKey, toolName),
    ...(policy.asyncMode !== undefined ? { asyncMode: policy.asyncMode } : {}),
    sendToClient: (message, relatedRequestId) =>
      clientFacing.send(message, relatedRequestId !== undefined ? { relatedRequestId } : undefined),
    sendToUpstream: (message) => upstream.send(message),
    onError,
  });
}

export async function runStdioProxy(
  spec: UpstreamSpec,
  options: RunProxyOptions = {},
): Promise<ProxySession> {
  const onError = options.onError ?? (() => {});
  const clientFacing = new StdioServerTransport();
  const upstream = createUpstreamTransport(spec);
  const interceptor = options.policy
    ? buildInterceptor(options.policy, clientFacing, upstream, onError)
    : undefined;

  const session = new ProxySession({
    clientFacing,
    upstream,
    interceptor,
    onError: options.onError,
  });
  await session.open();
  return session;
}
