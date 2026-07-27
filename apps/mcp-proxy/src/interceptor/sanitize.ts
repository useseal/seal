import type { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import { controlCharsRegex } from "@seal-dev/shared";

const MAX_LENGTH = 4096;

export function sanitizeText(text: string): string {
  return text.replace(controlCharsRegex(), "").slice(0, MAX_LENGTH);
}

const SANITIZED_KEYS = new Set(["description", "title", "name"]);

function sanitizeNode(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeNode);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      out[key] =
        typeof val === "string" && SANITIZED_KEYS.has(key) ? sanitizeText(val) : sanitizeNode(val);
    }
    return out;
  }
  return value;
}

export function sanitizeToolsListResult(message: JSONRPCMessage): JSONRPCMessage {
  const result = (message as { result?: unknown }).result;
  if (!result || typeof result !== "object") return message;
  const tools = (result as { tools?: unknown }).tools;
  if (!Array.isArray(tools)) return message;

  const sanitized = tools.map((tool) => sanitizeNode(tool));

  return { ...message, result: { ...result, tools: sanitized } };
}
