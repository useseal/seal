import { z } from "zod";

/** JSON-serializable value. Used for untrusted client payloads/context (JSONB columns). */
export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export const JsonValue: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(JsonValue), z.record(JsonValue)]),
);

export const JsonObject = z.record(JsonValue);
export type JsonObject = Record<string, JsonValue>;

export const JSON_MAX_DEPTH = 64;
export const JSON_MAX_NODES = 10_000;

/**
 * Reject untrusted JSON that is too deep or too large BEFORE it reaches the
 * recursive `JsonValue` (z.lazy) parser or `canonicalize` — either of which would
 * otherwise overflow the stack. Traversal is iterative so the guard itself is safe.
 */
export function assertBoundedJson(root: unknown): void {
  const stack: Array<{ value: unknown; depth: number }> = [{ value: root, depth: 0 }];
  let nodes = 0;
  while (stack.length > 0) {
    const item = stack.pop();
    if (item === undefined) break;
    if (item.depth > JSON_MAX_DEPTH) throw new RangeError("json nesting too deep");
    nodes += 1;
    if (nodes > JSON_MAX_NODES) throw new RangeError("json too large");
    const { value, depth } = item;
    if (Array.isArray(value)) {
      for (const child of value) stack.push({ value: child, depth: depth + 1 });
    } else if (value !== null && typeof value === "object") {
      for (const child of Object.values(value)) stack.push({ value: child, depth: depth + 1 });
    }
  }
}
