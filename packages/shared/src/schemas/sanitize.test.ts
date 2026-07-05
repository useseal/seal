import { describe, expect, it } from "vitest";

import { sanitizeForDisplay, sanitizeJsonForDisplay } from "./sanitize.js";

describe("sanitizeForDisplay", () => {
  it("escapes angle brackets and ampersands so markup cannot render", () => {
    expect(sanitizeForDisplay("<script>alert(1)</script> & <b>x</b>")).toBe(
      "&lt;script&gt;alert(1)&lt;/script&gt; &amp; &lt;b&gt;x&lt;/b&gt;",
    );
  });

  it("neutralizes Slack link/mention syntax", () => {
    expect(sanitizeForDisplay("<https://evil.test|click> <@U123> <!channel>")).toBe(
      "&lt;https://evil.test|click&gt; &lt;@U123&gt; &lt;!channel&gt;",
    );
  });

  it("strips control and zero-width characters but keeps newlines and tabs", () => {
    const input = "ab​c\td\ne‮f";
    expect(sanitizeForDisplay(input)).toBe("abc\td\nef");
  });

  it("normalizes CRLF to LF", () => {
    expect(sanitizeForDisplay("a\r\nb\rc")).toBe("a\nb\nc");
  });

  it("truncates to the max length with an ellipsis", () => {
    const out = sanitizeForDisplay("x".repeat(50), 10);
    expect(out).toHaveLength(10);
    expect(out.endsWith("…")).toBe(true);
  });

  it("coerces non-strings and nullish to a safe string", () => {
    expect(sanitizeForDisplay(null)).toBe("");
    expect(sanitizeForDisplay(undefined)).toBe("");
    expect(sanitizeForDisplay(42)).toBe("42");
  });
});

describe("sanitizeJsonForDisplay", () => {
  it("pretty-prints and sanitizes nested values", () => {
    const out = sanitizeJsonForDisplay({ note: "<b>hi</b>", n: 1 });
    expect(out).toContain("&lt;b&gt;hi&lt;/b&gt;");
    expect(out).toContain('"n": 1');
  });

  it("does not throw on circular structures", () => {
    const a: Record<string, unknown> = {};
    a.self = a;
    expect(() => sanitizeJsonForDisplay(a)).not.toThrow();
  });
});
