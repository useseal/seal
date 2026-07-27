import { canonicalize } from "../canonicalize.js";
import type { PolicyCondition, PolicyInput } from "../schemas/policy.js";

import { safeRegexTest } from "./regex.js";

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

function jsonEqual(a: unknown, b: unknown): boolean {
  try {
    return canonicalize(a) === canonicalize(b);
  } catch {
    return false;
  }
}

function containsOp(actual: unknown, value: unknown): boolean {
  if (typeof actual === "string" && typeof value === "string") {
    return actual.includes(value);
  }
  if (Array.isArray(actual)) {
    return actual.some((el) => jsonEqual(el, value));
  }
  return false;
}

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
