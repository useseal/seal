/**
 * Policy applicability matching (task 1.3): does this policy's `match` apply to the input?
 * `agent` is an exact match; `action` supports a simple `*` glob (exact when no `*`). An
 * absent `match.action`/`match.agent` matches anything.
 */
import type { PolicyInput, PolicyMatch } from "@sentinel/shared";

function escapeRegex(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Simple glob: `*` matches any run of characters, everything else is literal. Built by
 * escaping the literal segments between `*`s and joining with `.*`, so the resulting
 * RegExp has no nested quantifiers and cannot backtrack pathologically.
 */
export function globMatch(pattern: string, value: string): boolean {
  if (!pattern.includes("*")) return pattern === value;
  const source = "^" + pattern.split("*").map(escapeRegex).join(".*") + "$";
  return new RegExp(source).test(value);
}

/** True iff the policy's match block applies to the given input. */
export function matchPolicy(match: PolicyMatch, input: PolicyInput): boolean {
  if (match.agent !== undefined && match.agent !== input.agent) return false;
  if (match.action !== undefined && !globMatch(match.action, input.action)) return false;
  return true;
}
