import { z } from "zod";

import { ApprovalStatus, Verdict } from "./enums.js";
import { JsonObject, JsonValue } from "./json.js";

export const ApprovalRequestInput = z.object({
  action: z.string().min(1).max(200),
  payload: JsonObject,
  context: JsonObject.optional(),
  policyKey: z.string().min(1).max(200),
  agent: z.string().min(1).max(200).optional(),
  idempotencyKey: z.string().min(1).max(200).optional(),
});
export type ApprovalRequestInput = z.infer<typeof ApprovalRequestInput>;

export const ApprovalRequestView = z.object({
  id: z.string().uuid(),
  status: ApprovalStatus,
  action: z.string(),
  payload: JsonObject,
  context: JsonObject.optional(),
  createdAt: z.string().datetime(),
  expiresAt: z.string().datetime().nullable(),
  unresolvedPolicyKey: z.string().nullable().optional(),
  feedback: z.string().nullable().optional(),
  editedPayload: JsonObject.nullable().optional(),
});
export type ApprovalRequestView = z.infer<typeof ApprovalRequestView>;

export const ASK_ACTION = "seal.ask" as const;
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

export const DecisionInput = z.object({
  verdict: Verdict,
  feedback: z.string().max(5000).optional(),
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
