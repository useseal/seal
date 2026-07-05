const CONTROL_CHARS = new RegExp(
  // eslint-disable-next-line no-control-regex
  "[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F-\\u009F\\u200B-\\u200F\\u2028-\\u202E\\u2060-\\u2064\\u2066-\\u206F\\uFEFF]",
  "g",
);

const DEFAULT_MAX_LEN = 3000;

function coerce(input: unknown): string {
  if (typeof input === "string") return input;
  if (input == null) return "";
  if (typeof input === "number" || typeof input === "boolean" || typeof input === "bigint") {
    return String(input);
  }
  if (typeof input === "object") {
    try {
      return JSON.stringify(input);
    } catch {
      return "";
    }
  }
  return "";
}

export function sanitizeForDisplay(input: unknown, maxLen: number = DEFAULT_MAX_LEN): string {
  let s = coerce(input);
  s = s.replace(/\r\n?/g, "\n").replace(CONTROL_CHARS, "");
  s = s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  if (s.length > maxLen) s = `${s.slice(0, Math.max(0, maxLen - 1))}…`;
  return s;
}

export function sanitizeJsonForDisplay(value: unknown, maxLen: number = DEFAULT_MAX_LEN): string {
  let text: string;
  try {
    text = JSON.stringify(value, null, 2) ?? coerce(value);
  } catch {
    text = coerce(value);
  }
  return sanitizeForDisplay(text, maxLen);
}
