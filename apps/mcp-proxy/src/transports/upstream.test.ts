import { describe, expect, it } from "vitest";

import { createUpstreamTransport } from "./upstream.js";

function isTransport(value: unknown): boolean {
  const t = value as { start?: unknown; send?: unknown; close?: unknown };
  return (
    typeof t.start === "function" && typeof t.send === "function" && typeof t.close === "function"
  );
}

describe("createUpstreamTransport", () => {
  it("builds a stdio transport without spawning the process", () => {
    const transport = createUpstreamTransport({
      transport: "stdio",
      command: "node",
      args: ["x.js"],
    });
    expect(isTransport(transport)).toBe(true);
  });

  it("builds an http transport", () => {
    const transport = createUpstreamTransport({
      transport: "http",
      url: "http://localhost:9999/mcp",
    });
    expect(isTransport(transport)).toBe(true);
  });

  it("rejects a malformed upstream url", () => {
    expect(() => createUpstreamTransport({ transport: "http", url: "not a url" })).toThrow();
  });
});
