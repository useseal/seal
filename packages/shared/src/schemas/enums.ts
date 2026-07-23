import { z } from "zod";

export const approvalStatusValues = [
  "pending",
  "approved",
  "rejected",
  "expired",
  "escalated",
] as const;
export const ApprovalStatus = z.enum(approvalStatusValues);
export type ApprovalStatus = z.infer<typeof ApprovalStatus>;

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
  "policy.unresolved",
  "webhook.delivered",
  "webhook.failed",
  "auth.password_reset",
  "auth.password_changed",
  "auth.email_changed",
  "auth.sign_in_new_device",
  "auth.sessions_revoked",
] as const;
export const AuditEventType = z.enum(auditEventTypeValues);
export type AuditEventType = z.infer<typeof AuditEventType>;

export const credentialAuditEventTypeValues = [
  "auth.password_reset",
  "auth.password_changed",
  "auth.email_changed",
  "auth.sign_in_new_device",
  "auth.sessions_revoked",
] as const satisfies readonly AuditEventType[];
export const CredentialAuditEventType = z.enum(credentialAuditEventTypeValues);
export type CredentialAuditEventType = z.infer<typeof CredentialAuditEventType>;

export const userRoleValues = ["admin", "reviewer", "dev"] as const;
export const UserRole = z.enum(userRoleValues);
export type UserRole = z.infer<typeof UserRole>;

export const ROLE_LABEL: Record<UserRole, string> = {
  admin: "Admin",
  reviewer: "Reviewer",
  dev: "Dev",
};

export const ROLE_DESCRIPTION: Record<UserRole, string> = {
  admin: "Full access — manage team, keys, billing, and decide on requests.",
  reviewer: "Can review and decide on approval requests.",
  dev: "Can integrate agents and read; cannot decide or manage the org.",
};

export const planValues = ["free", "pro", "team", "enterprise"] as const;
export const Plan = z.enum(planValues);
export type Plan = z.infer<typeof Plan>;

export const approverChannelValues = ["slack", "email", "dashboard"] as const;
export const ApproverChannel = z.enum(approverChannelValues);
export type ApproverChannel = z.infer<typeof ApproverChannel>;

export const apiKeyScopeValues = [
  "approvals:write",
  "approvals:decide",
  "approvals:read",
  "audit:read",
  "webhooks:write",
  "webhooks:read",
  "billing:manage",
] as const;
export const ApiKeyScope = z.enum(apiKeyScopeValues);
export type ApiKeyScope = z.infer<typeof ApiKeyScope>;
