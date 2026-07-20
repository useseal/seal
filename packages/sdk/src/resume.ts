import type { ApprovalRequestView } from "@seal-dev/shared";

import { gateFetch, type GateContext } from "./client.js";

export function resumeApproval(ctx: GateContext, approvalId: string): Promise<ApprovalRequestView> {
  return gateFetch(ctx, `/v1/approvals/${encodeURIComponent(approvalId)}`);
}
