import { describe, expect, it } from "vitest";

import { err, isErr, isOk, mapResult, ok, unwrap } from "./result.js";

describe("Result", () => {
  it("ok/err carry values and narrow", () => {
    const good = ok(5);
    const bad = err("boom");
    expect(isOk(good)).toBe(true);
    expect(isErr(bad)).toBe(true);
    if (isOk(good)) expect(good.value).toBe(5);
    if (isErr(bad)) expect(bad.error).toBe("boom");
  });

  it("mapResult transforms ok and passes err through", () => {
    expect(mapResult(ok(2), (n) => n * 3)).toEqual(ok(6));
    expect(mapResult(err("e"), (n: number) => n * 3)).toEqual(err("e"));
  });

  it("unwrap throws on err", () => {
    expect(unwrap(ok("v"))).toBe("v");
    expect(() => unwrap(err("nope"))).toThrow();
  });
});
