import { describe, expect, it } from "vitest";

import { RetentionInput } from "./retention.js";

describe("RetentionInput", () => {
  it("accepts null (retain forever) and in-range day counts", () => {
    expect(RetentionInput.safeParse({ retentionDays: null }).success).toBe(true);
    expect(RetentionInput.safeParse({ retentionDays: 1 }).success).toBe(true);
    expect(RetentionInput.safeParse({ retentionDays: 3650 }).success).toBe(true);
  });

  it("rejects zero, negatives, fractions, and out-of-range values", () => {
    expect(RetentionInput.safeParse({ retentionDays: 0 }).success).toBe(false);
    expect(RetentionInput.safeParse({ retentionDays: -1 }).success).toBe(false);
    expect(RetentionInput.safeParse({ retentionDays: 1.5 }).success).toBe(false);
    expect(RetentionInput.safeParse({ retentionDays: 3651 }).success).toBe(false);
  });
});
