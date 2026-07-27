import type { PolicyInput, PolicyMatch } from "../schemas/policy.js";

function escapeRegex(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function globMatch(pattern: string, value: string): boolean {
  if (!pattern.includes("*")) return pattern === value;
  const source = "^" + pattern.split("*").map(escapeRegex).join(".*") + "$";
  return new RegExp(source).test(value);
}

export function matchPolicy(match: PolicyMatch, input: PolicyInput): boolean {
  if (match.agent !== undefined && match.agent !== input.agent) return false;
  if (match.action !== undefined && !globMatch(match.action, input.action)) return false;
  return true;
}
