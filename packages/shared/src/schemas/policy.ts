import { z } from "zod";

import { ApproverChannel, ConditionOp, PolicyVerdict } from "./enums.js";
import { JsonValue } from "./json.js";

/**
 * Declarative policy definition (PROJECT.md §5). The policy engine (task 1.3) evaluates
 * `rules` in order against the request; the first matching rule's `then` verdict wins.
 * Default is fail-closed (`require_approval`/`deny`) when nothing matches.
 */

/** A single condition over a field of the request payload/context. */
export const PolicyCondition = z.object({
  /** Dot-path into the request, e.g. "payload.amount" or "action". */
  field: z.string().min(1),
  op: ConditionOp,
  value: JsonValue,
});
export type PolicyCondition = z.infer<typeof PolicyCondition>;

export const PolicyRule = z.object({
  /** All conditions must hold (AND). Empty = always matches. */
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
  /** User ids or team ids to notify at this step. */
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
  /** Fail-closed default: on timeout, deny unless a policy opts into escalate. */
  onTimeout: z.enum(["deny", "escalate"]).default("deny"),
});
export type PolicyApprovers = z.infer<typeof PolicyApprovers>;

export const PolicyDefinition = z.object({
  match: PolicyMatch,
  rules: z.array(PolicyRule),
  approvers: PolicyApprovers,
});
export type PolicyDefinition = z.infer<typeof PolicyDefinition>;
