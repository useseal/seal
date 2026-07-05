/**
 * Policy engine v1 (task 1.3) — deterministic, fail-closed, pure (no I/O).
 *
 * `evaluate` runs the policy's rules in order against the input; the first rule whose
 * conditions all hold wins (empty `when` always matches). If the policy's `match` block
 * does not apply, or no rule matches, the verdict is the fail-closed default —
 * `require_approval`, never `allow` (PROJECT.md §7). The endpoint (1.4) turns this result
 * into an auto-approve or a pending request and writes the `policy.evaluated` audit event;
 * the engine itself performs no side effects.
 */
import type {
  PolicyDefinition,
  PolicyInput,
  PolicyResult,
  PolicyRuleTrace,
  PolicyVerdict,
} from "@sentinel/shared";

import { evaluateCondition } from "./policy.conditions.js";
import { matchPolicy } from "./policy.match.js";

/** The verdict when nothing grants a decision. Fail-closed: never `allow`. */
export const FAIL_CLOSED_VERDICT: PolicyVerdict = "require_approval";

export function evaluate(policy: PolicyDefinition, input: PolicyInput): PolicyResult {
  // Policy does not apply to this action/agent → fail closed without running rules.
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
    const matched = conditions.every((c) => c.passed); // empty `when` → matches
    trace.push({ ruleIndex: i, matched, conditions });

    if (matched) {
      return { verdict: rule.then, matchedRuleIndex: i, applied: true, trace };
    }
  }

  // Matched the policy but no rule fired → fail-closed default.
  return { verdict: FAIL_CLOSED_VERDICT, matchedRuleIndex: -1, applied: true, trace };
}
