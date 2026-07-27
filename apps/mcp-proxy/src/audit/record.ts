import type { JsonObject } from "@seal-dev/shared";

import type { LocalGateEvent } from "../gate/local.js";

import type { AppendInput, LocalAuditLog } from "./jsonl.js";

function toAppendInput(event: LocalGateEvent): AppendInput {
  if (event.type === "policy.evaluated") {
    return {
      type: "policy.evaluated",
      data: {
        approvalId: event.view.id,
        policyKey: event.policyKey,
        verdict: event.verdict,
        applied: event.applied,
      },
    };
  }

  const data: JsonObject = {
    approvalId: event.view.id,
    action: event.view.action,
    status: event.view.status,
    payload: event.view.payload,
  };
  if (event.type === "approval.decided" && event.view.editedPayload) {
    data.editedPayload = event.view.editedPayload;
  }
  return { type: event.type, data };
}

// Fire-and-forget by design: the gate must answer the agent at policy speed and must
// never block on disk. A failed append is surfaced, never swallowed, but it does not
// change the verdict — the log records history, it does not gate on it.
export function recordToAuditLog(
  log: LocalAuditLog,
  onError: (error: Error) => void,
): (event: LocalGateEvent) => void {
  return (event) => {
    void log.append(toAppendInput(event)).catch((error: unknown) => {
      onError(error instanceof Error ? error : new Error(String(error)));
    });
  };
}
