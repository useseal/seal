import type { Plan } from "./enums.js";

export interface PlanFeatures {
  readonly slack: boolean;
  readonly auditExport: boolean;
  readonly escalation: boolean;
  readonly advancedPolicies: boolean;
  readonly evidencePack: boolean;
  readonly sso: boolean;
  readonly selfHosted: boolean;
  readonly sla: boolean;
}

export type BillingInterval = "monthly" | "annual";
export const billingIntervals: readonly BillingInterval[] = ["monthly", "annual"] as const;

export interface PlanMeta {
  readonly id: Plan;
  readonly label: string;
  readonly monthlyPriceUsd: number | null;
  /** Per-year price when billed annually (≈ 2 months free vs monthly). `null` = no annual option. */
  readonly annualPriceUsd: number | null;
  readonly includedApprovals: number | null;
  readonly overagePer1kUsd: number | null;
  readonly maxReviewers: number | null;
  readonly auditRetentionDays: number | null;
  readonly features: PlanFeatures;
}

/** True if the plan can be self-served through Stripe checkout (has a real price). */
export function isPurchasable(plan: Plan): boolean {
  return plan === "pro" || plan === "team";
}

const NO_FEATURES: PlanFeatures = {
  slack: false,
  auditExport: false,
  escalation: false,
  advancedPolicies: false,
  evidencePack: false,
  sso: false,
  selfHosted: false,
  sla: false,
};

export const PLANS: Record<Plan, PlanMeta> = {
  free: {
    id: "free",
    label: "Free",
    monthlyPriceUsd: 0,
    annualPriceUsd: null,
    includedApprovals: 1000,
    overagePer1kUsd: null,
    maxReviewers: 1,
    auditRetentionDays: 7,
    features: NO_FEATURES,
  },
  pro: {
    id: "pro",
    label: "Pro",
    monthlyPriceUsd: 49,
    annualPriceUsd: 490,
    includedApprovals: 10_000,
    overagePer1kUsd: 5,
    maxReviewers: null,
    auditRetentionDays: 90,
    features: { ...NO_FEATURES, slack: true, auditExport: true },
  },
  team: {
    id: "team",
    label: "Team",
    monthlyPriceUsd: 249,
    annualPriceUsd: 2490,
    includedApprovals: 50_000,
    overagePer1kUsd: 4,
    maxReviewers: null,
    auditRetentionDays: 365,
    features: {
      ...NO_FEATURES,
      slack: true,
      auditExport: true,
      escalation: true,
      advancedPolicies: true,
      evidencePack: true,
    },
  },
  enterprise: {
    id: "enterprise",
    label: "Enterprise",
    monthlyPriceUsd: null,
    annualPriceUsd: null,
    includedApprovals: null,
    overagePer1kUsd: null,
    maxReviewers: null,
    auditRetentionDays: null,
    features: {
      slack: true,
      auditExport: true,
      escalation: true,
      advancedPolicies: true,
      evidencePack: true,
      sso: true,
      selfHosted: true,
      sla: true,
    },
  },
};

export const FREE_PLAN_INCLUDED_APPROVALS = PLANS.free.includedApprovals ?? 0;
