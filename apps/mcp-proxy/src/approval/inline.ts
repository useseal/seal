import type { JSONRPCMessage, RequestId } from "@modelcontextprotocol/sdk/types.js";
import type { ApprovalRequestView } from "@sentinel/shared";

import { presentApproval } from "./present.js";

export type ElicitAction = "accept" | "decline" | "cancel";

export const ELICIT_ID_PREFIX = "sentinel-elicit-";

export function isElicitId(id: unknown): boolean {
  return typeof id === "string" && id.startsWith(ELICIT_ID_PREFIX);
}

export function clientSupportsElicitation(params: Record<string, unknown> | undefined): boolean {
  const capabilities = params?.capabilities;
  return (
    typeof capabilities === "object" &&
    capabilities !== null &&
    "elicitation" in (capabilities as Record<string, unknown>)
  );
}

export function elicitationCreate(id: RequestId, view: ApprovalRequestView): JSONRPCMessage {
  return {
    jsonrpc: "2.0",
    id,
    method: "elicitation/create",
    params: {
      message: presentApproval(view),
      requestedSchema: { type: "object", properties: {} },
    },
  };
}

export function elicitAction(message: JSONRPCMessage): ElicitAction {
  const m = message as { result?: { action?: unknown }; error?: unknown };
  if (m.error !== undefined) return "cancel";
  const action = m.result?.action;
  return action === "accept" || action === "decline" ? action : "cancel";
}

export const DEFAULT_INLINE_TIMEOUT_MS = 300_000;

export function elicitTimeoutMs(expiresAt: string | null): number {
  if (!expiresAt) return DEFAULT_INLINE_TIMEOUT_MS;
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (!Number.isFinite(ms)) return DEFAULT_INLINE_TIMEOUT_MS;
  if (ms <= 0) return 0;
  return Math.min(ms, DEFAULT_INLINE_TIMEOUT_MS);
}
