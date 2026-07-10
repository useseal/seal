import { describe, expect, it } from "vitest";

import { SDK_PACKAGE } from "./index.js";

describe("@seal/sdk smoke", () => {
  it("exposes its package name", () => {
    expect(SDK_PACKAGE).toBe("@seal/sdk");
  });
});
