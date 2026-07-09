import { z } from "zod";

import { ApprovalStatus, Verdict } from "./enums.js";
import { JsonObject, JsonValue } from "./json.js";

/**
 * Request body for `POST /v1/approvals` (task 1.4). The agent describes an action it
 * wants to take; `context` carries the agent's reasoning and the data to show a reviewer.
 */
export const ApprovalRequestInput = z.object({
  action: z.string().min(1).max(200),
  payload: JsonObject,
  context: JsonObject.optional(),
  policyKey: z.string().min(1).max(200),
  agent: z.string().min(1).max(200).optional(),
  /** Client-supplied key to make request creation idempotent. */
  idempotencyKey: z.string().min(1).max(200).optional(),
});
export type ApprovalRequestInput = z.infer<typeof ApprovalRequestInput>;

/** Response contract for creating/reading an approval. */
export const ApprovalRequestView = z.object({
  id: z.string().uuid(),
  status: ApprovalStatus,
  action: z.string(),
  payload: JsonObject,
  context: JsonObject.optional(),
  createdAt: z.string().datetime(),
  expiresAt: z.string().datetime().nullable(),
  feedback: z.string().nullable().optional(),
  editedPayload: JsonObject.nullable().optional(),
});
export type ApprovalRequestView = z.infer<typeof ApprovalRequestView>;

export const ASK_ACTION = "sentinel.ask" as const;
export const ASK_QUESTION_MAX = 2000;
export const ASK_ANSWER_MAX = 5000;

export function isAskAction(action: string): boolean {
  return action === ASK_ACTION;
}

export const AskInput = z.object({
  question: z.string().min(1).max(ASK_QUESTION_MAX),
  policyKey: z.string().min(1).max(200),
  context: JsonObject.optional(),
  agent: z.string().min(1).max(200).optional(),
  idempotencyKey: z.string().min(1).max(200).optional(),
});
export type AskInput = z.infer<typeof AskInput>;

/** A reviewer's decision on a pending approval (task 1.8). */
export const DecisionInput = z.object({
  verdict: Verdict,
  feedback: z.string().max(5000).optional(),
  /** Edit-and-approve: reviewer alters the payload before it executes. */
  editedPayload: JsonObject.optional(),
});
export type DecisionInput = z.infer<typeof DecisionInput>;

export const DecisionView = z.object({
  id: z.string().uuid(),
  approvalId: z.string().uuid(),
  reviewerId: z.string(),
  verdict: Verdict,
  feedback: z.string().nullable(),
  editedPayload: JsonValue.nullable(),
  decidedAt: z.string().datetime(),
});
export type DecisionView = z.infer<typeof DecisionView>;
