import { ASK_ACTION, type AskInput } from "@seal-dev/shared";

import type { GateContext } from "./client.js";
import { requireApproval, type RequireOptions } from "./require.js";

export interface AskResult {
  readonly answer: string;
  readonly approvalId: string;
}

export async function askHuman(
  ctx: GateContext,
  input: AskInput,
  options: RequireOptions = {},
): Promise<AskResult> {
  const view = await requireApproval(
    ctx,
    {
      action: ASK_ACTION,
      payload: { question: input.question },
      policyKey: input.policyKey,
      ...(input.context ? { context: input.context } : {}),
      ...(input.agent ? { agent: input.agent } : {}),
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
    },
    options,
  );

  return { answer: view.feedback ?? "", approvalId: view.id };
}
