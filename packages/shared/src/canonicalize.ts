/**
 * Deterministic JSON serialization with stable key ordering.
 *
 * The audit hash chain (task 1.1) computes `sha256(prev_hash + canonicalize(data))`.
 * Two logically-equal payloads MUST produce byte-identical output regardless of key
 * insertion order, or the chain would be non-reproducible. Arrays keep their order
 * (semantically significant); object keys are sorted ascending by code unit.
 *
 * Follows `JSON.stringify` semantics for value handling: `undefined`/functions/symbols
 * are dropped from objects and become `null` inside arrays. Non-finite numbers are
 * rejected because they are not representable and would silently corrupt a hash.
 */
const MAX_DEPTH = 100;

export function canonicalize(value: unknown): string {
  return build(value, 0);
}

function build(value: unknown, depth: number): string {
  if (depth > MAX_DEPTH) throw new Error("canonicalize: value nested too deeply");
  if (value === null) return "null";

  const type = typeof value;

  if (type === "number") {
    if (!Number.isFinite(value)) {
      throw new Error("canonicalize: non-finite number is not serializable");
    }
    return JSON.stringify(value);
  }

  if (type === "boolean" || type === "string") {
    return JSON.stringify(value);
  }

  if (type === "bigint") {
    throw new Error("canonicalize: bigint is not serializable");
  }

  if (Array.isArray(value)) {
    const items = value.map((item) => {
      const t = typeof item;
      if (item === undefined || t === "function" || t === "symbol") return "null";
      return build(item, depth + 1);
    });
    return `[${items.join(",")}]`;
  }

  if (type === "object") {
    // Support objects exposing a JSON representation (e.g. Date).
    const maybeToJSON = value as { toJSON?: () => unknown };
    if (typeof maybeToJSON.toJSON === "function") {
      return build(maybeToJSON.toJSON(), depth + 1);
    }

    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    const entries: string[] = [];
    for (const key of keys) {
      const v = record[key];
      const t = typeof v;
      if (v === undefined || t === "function" || t === "symbol") continue;
      entries.push(`${JSON.stringify(key)}:${build(v, depth + 1)}`);
    }
    return `{${entries.join(",")}}`;
  }

  // undefined / function / symbol at the top level have no JSON representation.
  throw new Error(`canonicalize: value of type ${type} is not serializable`);
}
