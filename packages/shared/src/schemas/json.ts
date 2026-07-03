import { z } from "zod";

/** JSON-serializable value. Used for untrusted client payloads/context (JSONB columns). */
export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export const JsonValue: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(JsonValue), z.record(JsonValue)]),
);

export const JsonObject = z.record(JsonValue);
export type JsonObject = Record<string, JsonValue>;
