/**
 * Condition evaluators for the policy engine (task 1.3). All total and side-effect-free:
 * an unknown field, a type mismatch, or an unrepresentable value yields `false`, never a
 * throw (PROJECT.md §7 fail-safe — a condition can never crash evaluation).
 */
import { canonicalize, type PolicyCondition, type PolicyInput } from "@sentinel/shared";

import { safeRegexTest } from "./policy.regex.js";

/**
 * Resolves a dot-path (e.g. "payload.amount", "action") against the input. Returns
 * `undefined` for any missing segment or when a non-object is traversed. Numeric segments
 * index into arrays naturally (bracket access on the array).
 */
export function getByPath(input: unknown, path: string): unknown {
  let cur: unknown = input;
  for (const segment of path.split(".")) {
    if (cur === null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[segment];
    if (cur === undefined) return undefined;
  }
  return cur;
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

/** Deep JSON equality via canonical serialisation (key-order independent). */
function jsonEqual(a: unknown, b: unknown): boolean {
  try {
    return canonicalize(a) === canonicalize(b);
  } catch {
    return false; // unrepresentable value (e.g. bigint) → not equal, never throws
  }
}

/** `contains`: substring for strings, membership for arrays; false otherwise. */
function containsOp(actual: unknown, value: unknown): boolean {
  if (typeof actual === "string" && typeof value === "string") {
    return actual.includes(value);
  }
  if (Array.isArray(actual)) {
    return actual.some((el) => jsonEqual(el, value));
  }
  return false;
}

/**
 * Evaluates one condition against the input. Coercion is deliberately strict: `gt`/`lt`
 * require both operands to be finite numbers; `regex` requires both to be strings; a
 * missing field is always false. This keeps evaluation deterministic and untrusted-input
 * safe (no implicit string↔number coercion that an attacker could exploit).
 */
export function evaluateCondition(input: PolicyInput, cond: PolicyCondition): boolean {
  const actual = getByPath(input, cond.field);
  if (actual === undefined) return false;

  switch (cond.op) {
    case "eq":
      return jsonEqual(actual, cond.value);
    case "neq":
      return !jsonEqual(actual, cond.value);
    case "gt":
      return isFiniteNumber(actual) && isFiniteNumber(cond.value) && actual > cond.value;
    case "lt":
      return isFiniteNumber(actual) && isFiniteNumber(cond.value) && actual < cond.value;
    case "contains":
      return containsOp(actual, cond.value);
    case "regex":
      return typeof actual === "string" && typeof cond.value === "string"
        ? safeRegexTest(cond.value, actual)
        : false;
  }
}
