import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("../styles/tokens.css", import.meta.url)), "utf8")
  .replace(/\r\n/g, "\n")
  .replace(/\/\*[\s\S]*?\*\//g, "");

const AA_NORMAL = 4.5;
const AA_NON_TEXT = 3;

type Decls = Record<string, string>;

function rules(): { selectors: string[]; decls: Decls }[] {
  const out: { selectors: string[]; decls: Decls }[] = [];
  for (const [, head, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = head!
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const decls: Decls = {};
    for (const [, name, value] of body!.matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
      decls[name!.trim()] = value!.trim().replace(/\s+/g, " ");
    }
    if (Object.keys(decls).length > 0) out.push({ selectors, decls });
  }
  return out;
}

const parsed = rules();

function rule(selector: string, occurrence = 0) {
  const hit = parsed.filter((r) => r.selectors.includes(selector))[occurrence];
  if (!hit) throw new Error(`selector not found: ${selector} #${occurrence}`);
  return hit;
}

function block(selector: string, occurrence = 0): Decls {
  return rule(selector, occurrence).decls;
}

const primitives = block(":root", 0);
const dark = { ...primitives, ...block(":root", 1) };
const light = { ...dark, ...block(':root[data-theme="light"]') };

function resolve(value: string, scope: Record<string, string>, depth = 0): string {
  if (depth > 10) throw new Error(`var cycle: ${value}`);
  const varMatch = /^var\((--[\w-]+)\)$/.exec(value.trim());
  if (!varMatch) return value.trim();
  const next = scope[varMatch[1]!];
  if (next === undefined) throw new Error(`unresolved var: ${varMatch[1]}`);
  return resolve(next, scope, depth + 1);
}

type Rgb = [number, number, number];

function toRgb(hex: string): Rgb {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
}

function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

function composite(fg: string, alpha: number, bg: string): string {
  const f = toRgb(fg);
  const b = toRgb(bg);
  return (
    "#" +
    [0, 1, 2]
      .map((i) =>
        Math.round(f[i]! * alpha + b[i]! * (1 - alpha))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

function quiet(name: string, scope: Record<string, string>): { color: string; alpha: number } {
  const raw = scope[`--${name}-quiet`];
  if (raw === undefined) throw new Error(`missing --${name}-quiet`);
  const m = /color-mix\(in oklab,\s*var\((--[\w-]+)\)\s*(\d+)%,\s*transparent\)/.exec(raw);
  if (!m) throw new Error(`unexpected quiet form: ${raw}`);
  return { color: resolve(`var(${m[1]})`, scope), alpha: Number(m[2]) / 100 };
}

const VERDICTS = ["approve", "reject", "pending", "escalated", "expired"] as const;

const TEXT_SURFACES = ["--paper", "--surface-1", "--surface-2"] as const;
const CHROME_SURFACES = ["--surface-3"] as const;
const ALL_SURFACES = [...TEXT_SURFACES, ...CHROME_SURFACES] as const;

const THEMES = [
  { name: "dark", scope: dark },
  { name: "light", scope: light },
] as const;

describe.each(THEMES)("$name theme", ({ scope }) => {
  it.each(VERDICTS)("%s chip text meets AA on its quiet tint", (verdict) => {
    const ink = resolve(`var(--${verdict}-ink)`, scope);
    const tint = quiet(verdict, scope);

    for (const surface of TEXT_SURFACES) {
      const bg = composite(tint.color, tint.alpha, resolve(`var(${surface})`, scope));
      expect(contrast(ink, bg), `${verdict}-ink on quiet over ${surface}`).toBeGreaterThanOrEqual(
        AA_NORMAL,
      );
    }
  });

  it.each(VERDICTS)("%s ink meets AA as plain text on every surface", (verdict) => {
    const ink = resolve(`var(--${verdict}-ink)`, scope);

    for (const surface of TEXT_SURFACES) {
      expect(
        contrast(ink, resolve(`var(${surface})`, scope)),
        `${verdict}-ink on ${surface}`,
      ).toBeGreaterThanOrEqual(AA_NORMAL);
    }
  });

  it.each(["--text", "--text-dim"])("%s meets AA on every surface", (token) => {
    const fg = resolve(`var(${token})`, scope);

    for (const surface of ALL_SURFACES) {
      expect(
        contrast(fg, resolve(`var(${surface})`, scope)),
        `${token} on ${surface}`,
      ).toBeGreaterThanOrEqual(AA_NORMAL);
    }
  });

  it("--text-faint meets AA on the surfaces it is allowed to carry text on", () => {
    const fg = resolve("var(--text-faint)", scope);

    for (const surface of TEXT_SURFACES) {
      expect(
        contrast(fg, resolve(`var(${surface})`, scope)),
        `--text-faint on ${surface}`,
      ).toBeGreaterThanOrEqual(AA_NORMAL);
    }
  });

  it("primary button label meets AA on the brand fill", () => {
    expect(
      contrast(resolve("var(--text-on-brand)", scope), resolve("var(--brand)", scope)),
    ).toBeGreaterThanOrEqual(AA_NORMAL);
  });

  it("brand meets AA as text on every surface", () => {
    const brand = resolve("var(--brand-ink)", scope);

    for (const surface of TEXT_SURFACES) {
      expect(
        contrast(brand, resolve(`var(${surface})`, scope)),
        `--brand-ink on ${surface}`,
      ).toBeGreaterThanOrEqual(AA_NORMAL);
    }
  });

  it("focus ring meets non-text contrast on every surface", () => {
    const ring = resolve("var(--focus-ring)", scope);

    for (const surface of ALL_SURFACES) {
      expect(
        contrast(ring, resolve(`var(${surface})`, scope)),
        `--focus-ring on ${surface}`,
      ).toBeGreaterThanOrEqual(AA_NON_TEXT);
    }
  });
});

describe("theme block parity", () => {
  const explicit = block(':root[data-theme="light"]');

  it.each([
    ["prefers-color-scheme fallback", ':root:not([data-theme="dark"])'],
    ["print", ':root[data-theme="dark"]'],
  ])("the %s light block matches the explicit light theme", (_name, selector) => {
    const other = block(selector);

    expect(Object.keys(other).sort()).toEqual(Object.keys(explicit).sort());
    for (const [name, value] of Object.entries(explicit)) {
      expect(other[name], `${name} drifted from :root[data-theme="light"]`).toBe(value);
    }
  });

  it("the dark-locked surface inherits the dark palette instead of re-pinning it", () => {
    expect(rule(":root", 1).selectors).toContain(".theme-dark");
  });

  it("print re-pins every surface that locks the dark palette", () => {
    const print = rule(':root[data-theme="dark"]').selectors;

    for (const selector of rule(":root", 1).selectors) {
      expect(print, `${selector} keeps its dark ink on white paper`).toContain(selector);
    }
  });
});
