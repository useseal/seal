import { z } from "zod";

import { ApproverChannel, ConditionOp, PolicyVerdict } from "./enums.js";
import { JsonValue } from "./json.js";

export const PolicyCondition = z.object({
  field: z.string().min(1),
  op: ConditionOp,
  value: JsonValue,
});
export type PolicyCondition = z.infer<typeof PolicyCondition>;

export const PolicyRule = z.object({
  when: z.array(PolicyCondition).default([]),
  then: PolicyVerdict,
});
export type PolicyRule = z.infer<typeof PolicyRule>;

export const PolicyMatch = z.object({
  action: z.string().optional(),
  agent: z.string().optional(),
});
export type PolicyMatch = z.infer<typeof PolicyMatch>;

export const EscalationStep = z.object({
  channel: ApproverChannel,
  targets: z.array(z.string()).default([]),
  timeoutSeconds: z.number().int().positive(),
});
export type EscalationStep = z.infer<typeof EscalationStep>;

export const PolicyApprovers = z.object({
  channel: ApproverChannel,
  users: z.array(z.string()).default([]),
  teams: z.array(z.string()).default([]),
  escalation: z.array(EscalationStep).default([]),
  timeoutSeconds: z.number().int().positive(),
  onTimeout: z.enum(["deny", "escalate"]).default("deny"),
});
export type PolicyApprovers = z.infer<typeof PolicyApprovers>;

export const PolicyDefinition = z.object({
  match: PolicyMatch,
  rules: z.array(PolicyRule),
  approvers: PolicyApprovers,
});
export type PolicyDefinition = z.infer<typeof PolicyDefinition>;

export interface PolicyInput {
  readonly action: string;
  readonly agent?: string;
  readonly payload: JsonValue;
  readonly context?: JsonValue;
}

export interface PolicyConditionTrace {
  readonly field: string;
  readonly op: ConditionOp;
  readonly passed: boolean;
}

export interface PolicyRuleTrace {
  readonly ruleIndex: number;
  readonly matched: boolean;
  readonly conditions: readonly PolicyConditionTrace[];
}

export interface PolicyResult {
  readonly verdict: PolicyVerdict;
  readonly matchedRuleIndex: number;
  readonly applied: boolean;
  readonly trace: readonly PolicyRuleTrace[];
}
