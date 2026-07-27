import type { PolicyVerdict } from "../schemas/enums.js";
import type {
  PolicyDefinition,
  PolicyInput,
  PolicyResult,
  PolicyRuleTrace,
} from "../schemas/policy.js";

import { evaluateCondition } from "./conditions.js";
import { matchPolicy } from "./match.js";

export const FAIL_CLOSED_VERDICT: PolicyVerdict = "require_approval";

export function evaluate(policy: PolicyDefinition, input: PolicyInput): PolicyResult {
  if (!matchPolicy(policy.match, input)) {
    return { verdict: FAIL_CLOSED_VERDICT, matchedRuleIndex: -1, applied: false, trace: [] };
  }

  const trace: PolicyRuleTrace[] = [];
  for (const [i, rule] of policy.rules.entries()) {
    const conditions = rule.when.map((cond) => ({
      field: cond.field,
      op: cond.op,
      passed: evaluateCondition(input, cond),
    }));
    const matched = conditions.every((c) => c.passed);
    trace.push({ ruleIndex: i, matched, conditions });

    if (matched) {
      return { verdict: rule.then, matchedRuleIndex: i, applied: true, trace };
    }
  }

  return { verdict: FAIL_CLOSED_VERDICT, matchedRuleIndex: -1, applied: true, trace };
}
