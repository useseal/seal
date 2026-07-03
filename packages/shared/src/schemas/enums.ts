import { z } from "zod";

/**
 * Enum value tuples are the single source of truth. Both the Zod schemas here and
 * the Drizzle `pgEnum`s (task 0.4) import these tuples, so DB and protocol can never
 * drift — a compile-time cross-check (acceptance criterion of 0.4).
 */

export const approvalStatusValues = [
  "pending",
  "approved",
  "rejected",
  "expired",
  "escalated",
] as const;
export const ApprovalStatus = z.enum(approvalStatusValues);
export type ApprovalStatus = z.infer<typeof ApprovalStatus>;

/** Valid state transitions for an ApprovalRequest (PROJECT.md §5 invariant). */
export const APPROVAL_TRANSITIONS: Record<ApprovalStatus, readonly ApprovalStatus[]> = {
  pending: ["approved", "rejected", "expired", "escalated"],
  approved: [],
  rejected: [],
  expired: [],
  escalated: ["approved", "rejected", "expired"],
};

export const verdictValues = ["approved", "rejected"] as const;
export const Verdict = z.enum(verdictValues);
export type Verdict = z.infer<typeof Verdict>;

export const conditionOpValues = ["gt", "lt", "eq", "neq", "regex", "contains"] as const;
export const ConditionOp = z.enum(conditionOpValues);
export type ConditionOp = z.infer<typeof ConditionOp>;

export const policyVerdictValues = ["allow", "deny", "require_approval"] as const;
export const PolicyVerdict = z.enum(policyVerdictValues);
export type PolicyVerdict = z.infer<typeof PolicyVerdict>;

export const auditEventTypeValues = [
  "approval.created",
  "approval.decided",
  "approval.expired",
  "approval.escalated",
  "policy.evaluated",
  "webhook.delivered",
  "webhook.failed",
] as const;
export const AuditEventType = z.enum(auditEventTypeValues);
export type AuditEventType = z.infer<typeof AuditEventType>;

export const userRoleValues = ["admin", "reviewer", "dev"] as const;
export const UserRole = z.enum(userRoleValues);
export type UserRole = z.infer<typeof UserRole>;

export const planValues = ["free", "pro", "team", "enterprise"] as const;
export const Plan = z.enum(planValues);
export type Plan = z.infer<typeof Plan>;

export const approverChannelValues = ["slack", "email", "dashboard"] as const;
export const ApproverChannel = z.enum(approverChannelValues);
export type ApproverChannel = z.infer<typeof ApproverChannel>;
