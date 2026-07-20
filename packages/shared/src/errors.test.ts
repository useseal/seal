import { describe, expect, it } from "vitest";

import { HTTP_STATUS_BY_KIND, serviceUnavailable } from "./errors.js";

describe("serviceUnavailable", () => {
  it("builds a service_unavailable domain error", () => {
    const e = serviceUnavailable("Billing is not configured");
    expect(e.kind).toBe("service_unavailable");
    expect(e.message).toBe("Billing is not configured");
  });

  it("maps to HTTP 503", () => {
    expect(HTTP_STATUS_BY_KIND.service_unavailable).toBe(503);
  });
});
