import type { JSONRPCMessage, RequestId } from "@modelcontextprotocol/sdk/types.js";
import type { ApprovalRequestInput, ApprovalRequestView } from "@sentinel/shared";

import { DEFAULT_ASYNC_MODE, pendingResult, type AsyncMode } from "../approval/async.js";
import { applyDecision } from "../approval/resume.js";

import { sanitizeToolsListResult } from "./sanitize.js";

export interface ApprovalGate {
  require(input: ApprovalRequestInput, options?: { poll?: boolean }): Promise<ApprovalRequestView>;
}

export interface Interceptor {
  handleClientMessage(message: JSONRPCMessage): Promise<boolean>;
  transformUpstreamMessage(message: JSONRPCMessage): JSONRPCMessage;
}

export interface ToolsCallInterceptorOptions {
  gate: ApprovalGate;
  policyKey: string;
  asyncMode?: AsyncMode;
  sendToClient: (message: JSONRPCMessage) => Promise<void>;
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
  const asyncMode = options.asyncMode ?? DEFAULT_ASYNC_MODE;

  const respondError = (id: RequestId, code: number, message: string): void => {
    options.sendToClient(errorMessage(id, code, message)).catch(options.onError);
  };

  const evaluate = async (
    message: JSONRPCMessage,
    id: RequestId,
    name: string,
    args: Record<string, unknown>,
  ): Promise<void> => {
    const input: ApprovalRequestInput = {
      action: name,
      payload: args as ApprovalRequestInput["payload"],
      policyKey: options.policyKey,
      context: { via: "mcp-proxy" },
    };
    try {
      if (asyncMode === "pending") {
        const view = await options.gate.require(input, { poll: false });
        if (view.status === "approved") {
          await options.sendToUpstream(applyDecision(message, view));
          return;
        }
        await options.sendToClient(pendingResult(id, view));
        return;
      }

      const view = await options.gate.require(input, { poll: true });
      if (view.status !== "approved") {
        respondError(id, DENY_CODE, `Approval not granted (${view.status})`);
        return;
      }
      await options.sendToUpstream(applyDecision(message, view));
    } catch (error) {
      respondError(id, DENY_CODE, error instanceof Error ? error.message : "Denied");
    }
  };

  return {
    handleClientMessage(message: JSONRPCMessage): Promise<boolean> {
      const request = asRequest(message);
      if (!request) return Promise.resolve(false);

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
