import { describe, expect, it } from "vitest";

import { MIN_PASSWORD_LENGTH, passwordSchema, resetPasswordSchema } from "./credentials.js";

describe("passwordSchema", () => {
  it("rejects a password below the shared minimum", () => {
    expect(passwordSchema.safeParse("a".repeat(MIN_PASSWORD_LENGTH - 1)).success).toBe(false);
  });

  it("accepts a password at the minimum", () => {
    expect(passwordSchema.safeParse("a".repeat(MIN_PASSWORD_LENGTH)).success).toBe(true);
  });

  it("bounds the upper length so a hash is never computed over an unbounded input", () => {
    expect(passwordSchema.safeParse("a".repeat(100_000)).success).toBe(false);
  });
});

describe("resetPasswordSchema", () => {
  const valid = "correct-horse-battery";

  it("rejects a mismatched confirmation", () => {
    const res = resetPasswordSchema.safeParse({
      password: valid,
      confirmPassword: `${valid}x`,
    });
    expect(res.success).toBe(false);
    expect(res.error?.issues[0]?.path).toEqual(["confirmPassword"]);
  });

  it("accepts a matching pair", () => {
    expect(resetPasswordSchema.safeParse({ password: valid, confirmPassword: valid }).success).toBe(
      true,
    );
  });
});
