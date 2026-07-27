import { randomUUID } from "node:crypto";

import type { JSONRPCMessage, RequestId } from "@modelcontextprotocol/sdk/types.js";
import type { ApprovalRequestInput, ApprovalRequestView, DecisionInput } from "@seal-dev/shared";

import { DEFAULT_ASYNC_MODE, pendingResult, type AsyncMode } from "../approval/async.js";
import {
  clientSupportsElicitation,
  elicitAction,
  elicitationCreate,
  elicitTimeoutMs,
  isElicitId,
  type ElicitAction,
} from "../approval/inline.js";
import { applyDecision } from "../approval/resume.js";

import { sanitizeToolsListResult } from "./sanitize.js";

export interface ApprovalGate {
  require(input: ApprovalRequestInput, options?: { poll?: boolean }): Promise<ApprovalRequestView>;
  wait(approvalId: string): Promise<ApprovalRequestView>;
  decide(approvalId: string, input: DecisionInput): Promise<ApprovalRequestView>;
}

export interface Interceptor {
  handleClientMessage(message: JSONRPCMessage): Promise<boolean>;
  transformUpstreamMessage(message: JSONRPCMessage): JSONRPCMessage;
}

export interface ToolsCallInterceptorOptions {
  gate: ApprovalGate;
  resolvePolicyKey: (toolName: string) => string | undefined;
  asyncMode?: AsyncMode;
  sendToClient: (message: JSONRPCMessage, relatedRequestId?: RequestId) => Promise<void>;
  sendToUpstream: (message: JSONRPCMessage) => Promise<void>;
  onError: (error: Error) => void;
}

interface JsonRpcRequest {
  jsonrpc: "2.0";
  id: RequestId;
  method: string;
  params?: Record<string, unknown>;
}

const DENY_CODE = -32001;
const INVALID_CODE = -32602;
const MAX_ARGS_BYTES = 256 * 1024;

function asRequest(message: JSONRPCMessage): JsonRpcRequest | undefined {
  const m = message as Partial<JsonRpcRequest>;
  if (typeof m.method !== "string" || m.id === undefined) return undefined;
  return m as JsonRpcRequest;
}

function responseId(message: JSONRPCMessage): RequestId | undefined {
  const m = message as { id?: RequestId; method?: unknown };
  return m.method === undefined ? m.id : undefined;
}

function errorMessage(id: RequestId, code: number, message: string): JSONRPCMessage {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

export function createToolsCallInterceptor(options: ToolsCallInterceptorOptions): Interceptor {
  const pendingToolsList = new Set<RequestId>();
  const pendingElicitations = new Map<RequestId, (message: JSONRPCMessage) => void>();
  const asyncMode = options.asyncMode ?? DEFAULT_ASYNC_MODE;
  let elicitationCapable = false;

  const respondError = (id: RequestId, code: number, message: string): void => {
    options.sendToClient(errorMessage(id, code, message)).catch(options.onError);
  };

  const forwardApproved = async (
    message: JSONRPCMessage,
    id: RequestId,
    view: ApprovalRequestView,
  ): Promise<void> => {
    if (view.status !== "approved") {
      respondError(id, DENY_CODE, `Approval not granted (${view.status})`);
      return;
    }
    await options.sendToUpstream(applyDecision(message, view));
  };

  const elicit = (
    view: ApprovalRequestView,
    relatedRequestId: RequestId,
  ): Promise<ElicitAction> => {
    const elicitId = `seal-elicit-${randomUUID()}`;
    return new Promise<ElicitAction>((resolve, reject) => {
      const timeoutMs = elicitTimeoutMs(view.expiresAt);
      if (timeoutMs <= 0) {
        reject(new Error("Approval already expired"));
        return;
      }
      const timer = setTimeout(() => {
        pendingElicitations.delete(elicitId);
        reject(new Error("Approval elicitation timed out"));
      }, timeoutMs);
      pendingElicitations.set(elicitId, (response) => {
        clearTimeout(timer);
        pendingElicitations.delete(elicitId);
        resolve(elicitAction(response));
      });
      // Associate with the in-flight tools/call so a Streamable HTTP transport streams
      // this server→client request on that request's SSE, not the standalone stream.
      options
        .sendToClient(elicitationCreate(elicitId, view), relatedRequestId)
        .catch((error: unknown) => {
          clearTimeout(timer);
          pendingElicitations.delete(elicitId);
          reject(error instanceof Error ? error : new Error(String(error)));
        });
    });
  };

  const runInline = async (
    message: JSONRPCMessage,
    id: RequestId,
    created: ApprovalRequestView,
  ): Promise<void> => {
    let action: ElicitAction;
    try {
      action = await elicit(created, id);
    } catch {
      respondError(id, DENY_CODE, "Approval elicitation failed");
      return;
    }
    const verdict = action === "accept" ? "approved" : "rejected";
    const decided = await options.gate.decide(created.id, { verdict });
    if (verdict === "approved") {
      await forwardApproved(message, id, decided);
    } else {
      respondError(id, DENY_CODE, "Approval rejected");
    }
  };

  const evaluate = async (
    message: JSONRPCMessage,
    id: RequestId,
    name: string,
    args: Record<string, unknown>,
  ): Promise<void> => {
    const policyKey = options.resolvePolicyKey(name);
    if (!policyKey) {
      respondError(id, DENY_CODE, `No policy configured for tool "${name}"`);
      return;
    }
    const input: ApprovalRequestInput = {
      action: name,
      payload: args as ApprovalRequestInput["payload"],
      policyKey,
      context: { via: "mcp-proxy" },
    };
    try {
      const created = await options.gate.require(input, { poll: false });
      if (created.status === "approved") {
        await options.sendToUpstream(applyDecision(message, created));
        return;
      }

      // A policy that denies settles the request immediately; never ask a human to
      // confirm a decision the policy already made.
      if (created.status === "rejected" || created.status === "expired") {
        respondError(id, DENY_CODE, `Approval not granted (${created.status})`);
        return;
      }

      if (elicitationCapable) {
        await runInline(message, id, created);
        return;
      }

      if (asyncMode === "pending") {
        await options.sendToClient(pendingResult(id, created));
        return;
      }

      const settled = await options.gate.wait(created.id);
      await forwardApproved(message, id, settled);
    } catch (error) {
      respondError(id, DENY_CODE, error instanceof Error ? error.message : "Denied");
    }
  };

  return {
    handleClientMessage(message: JSONRPCMessage): Promise<boolean> {
      const responseTarget = responseId(message);
      if (responseTarget !== undefined && isElicitId(responseTarget)) {
        pendingElicitations.get(responseTarget)?.(message);
        return Promise.resolve(true);
      }

      const request = asRequest(message);
      if (!request) return Promise.resolve(false);

      if (request.method === "initialize") {
        elicitationCapable = clientSupportsElicitation(request.params);
        return Promise.resolve(false);
      }

      if (request.method === "tools/list") {
        pendingToolsList.add(request.id);
        return Promise.resolve(false);
      }
      if (request.method !== "tools/call") return Promise.resolve(false);

      const params = request.params ?? {};
      const name = typeof params.name === "string" ? params.name : undefined;
      if (!name) {
        respondError(request.id, INVALID_CODE, "Invalid tools/call: missing name");
        return Promise.resolve(true);
      }
      const rawArgs = params.arguments;
      const args =
        rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs)
          ? (rawArgs as Record<string, unknown>)
          : {};

      if (Buffer.byteLength(JSON.stringify(args)) > MAX_ARGS_BYTES) {
        respondError(request.id, INVALID_CODE, "tools/call arguments too large");
        return Promise.resolve(true);
      }

      void evaluate(message, request.id, name, args);
      return Promise.resolve(true);
    },

    transformUpstreamMessage(message: JSONRPCMessage): JSONRPCMessage {
      const id = responseId(message);
      if (id !== undefined && pendingToolsList.has(id)) {
        pendingToolsList.delete(id);
        return sanitizeToolsListResult(message);
      }
      return message;
    },
  };
}
