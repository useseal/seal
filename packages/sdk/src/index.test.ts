import { describe, expect, it } from "vitest";

import { SDK_PACKAGE } from "./index.js";

describe("@seal-dev/sdk smoke", () => {
  it("exposes its package name", () => {
    expect(SDK_PACKAGE).toBe("@seal-dev/sdk");
  });
});
