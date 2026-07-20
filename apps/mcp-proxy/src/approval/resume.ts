import type { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import type { ApprovalRequestView } from "@seal-dev/shared";

export function applyDecision(message: JSONRPCMessage, view: ApprovalRequestView): JSONRPCMessage {
  if (!view.editedPayload) return message;
  const request = message as { params?: Record<string, unknown> };
  const params = request.params ?? {};
  return {
    ...(message as object),
    params: { ...params, arguments: view.editedPayload },
  } as unknown as JSONRPCMessage;
}
