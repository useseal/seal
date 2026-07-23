import { describe, expect, it } from "vitest";

import {
  changePasswordSchema,
  displayNameSchema,
  MAX_DISPLAY_NAME_LENGTH,
  MIN_PASSWORD_LENGTH,
  passwordSchema,
  resetPasswordSchema,
} from "./credentials.js";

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

describe("changePasswordSchema", () => {
  const current = "old-horse-battery";
  const next = "correct-horse-battery";

  it("requires a current password", () => {
    const res = changePasswordSchema.safeParse({
      currentPassword: "",
      newPassword: next,
      confirmPassword: next,
    });
    expect(res.success).toBe(false);
    expect(res.error?.issues[0]?.path).toEqual(["currentPassword"]);
  });

  it("holds the new password to the same minimum as a reset", () => {
    const short = "a".repeat(MIN_PASSWORD_LENGTH - 1);
    const res = changePasswordSchema.safeParse({
      currentPassword: current,
      newPassword: short,
      confirmPassword: short,
    });
    expect(res.success).toBe(false);
  });

  it("rejects a mismatched confirmation", () => {
    const res = changePasswordSchema.safeParse({
      currentPassword: current,
      newPassword: next,
      confirmPassword: `${next}x`,
    });
    expect(res.success).toBe(false);
    expect(res.error?.issues[0]?.path).toEqual(["confirmPassword"]);
  });

  it("rejects a rotation to the same password", () => {
    const res = changePasswordSchema.safeParse({
      currentPassword: next,
      newPassword: next,
      confirmPassword: next,
    });
    expect(res.success).toBe(false);
    expect(res.error?.issues[0]?.path).toEqual(["newPassword"]);
  });

  it("accepts a well-formed rotation", () => {
    expect(
      changePasswordSchema.safeParse({
        currentPassword: current,
        newPassword: next,
        confirmPassword: next,
      }).success,
    ).toBe(true);
  });
});

describe("displayNameSchema", () => {
  it("trims surrounding whitespace", () => {
    expect(displayNameSchema.parse("  Ada Lovelace  ")).toBe("Ada Lovelace");
  });

  it("rejects a blank name", () => {
    expect(displayNameSchema.safeParse("   ").success).toBe(false);
  });

  it("bounds the length so the audit trail cannot be flooded", () => {
    expect(displayNameSchema.safeParse("a".repeat(MAX_DISPLAY_NAME_LENGTH + 1)).success).toBe(
      false,
    );
  });
});
