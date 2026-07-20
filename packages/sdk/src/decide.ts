import type { ApprovalRequestView, DecisionInput } from "@seal-dev/shared";

import { gateFetch, type GateContext } from "./client.js";

export function decideApproval(
  ctx: GateContext,
  approvalId: string,
  input: DecisionInput,
): Promise<ApprovalRequestView> {
  return gateFetch(ctx, `/v1/approvals/${encodeURIComponent(approvalId)}/decision`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}
