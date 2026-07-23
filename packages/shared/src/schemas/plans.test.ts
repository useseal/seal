import { describe, expect, it } from "vitest";

import { planValues } from "./enums.js";
import { FREE_PLAN_INCLUDED_APPROVALS, PLANS } from "./plans.js";

describe("PLANS", () => {
  it("covers every plan enum value with a matching id", () => {
    for (const plan of planValues) {
      expect(PLANS[plan]?.id).toBe(plan);
    }
  });

  it("prices the free tier at 500 included approvals with no overage", () => {
    expect(PLANS.free.monthlyPriceUsd).toBe(0);
    expect(PLANS.free.includedApprovals).toBe(500);
    expect(PLANS.free.overagePer1kUsd).toBeNull();
    expect(FREE_PLAN_INCLUDED_APPROVALS).toBe(500);
  });

  it("prices the paid tiers as the live Stripe products do", () => {
    expect(PLANS.pro.monthlyPriceUsd).toBe(49);
    expect(PLANS.pro.annualPriceUsd).toBe(490);
    expect(PLANS.team.monthlyPriceUsd).toBe(249);
    expect(PLANS.team.annualPriceUsd).toBe(2490);
  });

  it("orders included volume and retention free < pro < team", () => {
    expect(PLANS.free.includedApprovals).toBeLessThan(PLANS.pro.includedApprovals ?? Infinity);
    expect(PLANS.pro.includedApprovals ?? 0).toBeLessThan(PLANS.team.includedApprovals ?? Infinity);
    expect(PLANS.free.auditRetentionDays ?? 0).toBeLessThan(PLANS.pro.auditRetentionDays ?? 0);
    expect(PLANS.pro.auditRetentionDays ?? 0).toBeLessThan(PLANS.team.auditRetentionDays ?? 0);
  });

  it("cheaper overage on the higher paid tier", () => {
    expect(PLANS.team.overagePer1kUsd ?? Infinity).toBeLessThan(PLANS.pro.overagePer1kUsd ?? 0);
  });

  it("gates escalation and evidence pack to team and above", () => {
    expect(PLANS.pro.features.escalation).toBe(false);
    expect(PLANS.pro.features.evidencePack).toBe(false);
    expect(PLANS.team.features.escalation).toBe(true);
    expect(PLANS.team.features.evidencePack).toBe(true);
  });

  it("reserves SSO / self-hosted / SLA for enterprise", () => {
    expect(PLANS.enterprise.features.sso).toBe(true);
    expect(PLANS.enterprise.features.selfHosted).toBe(true);
    expect(PLANS.team.features.sso).toBe(false);
  });
});
