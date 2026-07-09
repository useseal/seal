import type { JSONRPCMessage, RequestId } from "@modelcontextprotocol/sdk/types.js";
import type { ApprovalRequestView } from "@sentinel/shared";

export type AsyncMode = "hold" | "pending";

export const DEFAULT_ASYNC_MODE: AsyncMode = "hold";

export function pendingResult(id: RequestId, view: ApprovalRequestView): JSONRPCMessage {
  return {
    jsonrpc: "2.0",
    id,
    result: {
      isError: true,
      content: [
        {
          type: "text",
          text: `Approval pending (id ${view.id}). The call was not executed; resume once a decision is recorded.`,
        },
      ],
      structuredContent: { sentinel: { status: "pending", approvalId: view.id } },
    },
  };
}
