import { PassThrough } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";

import type { ApprovalRequestView } from "@seal-dev/shared";
import { describe, expect, it } from "vitest";

import { createTerminalDecider, sanitizeForTerminal, type TerminalIo } from "./terminal.js";

const ESC = "";

function view(overrides: Partial<ApprovalRequestView> = {}): ApprovalRequestView {
  return {
    id: "8f1c4a4e-2b8e-4a4e-9d3a-2b8e4a4e9d3a",
    status: "pending",
    action: "create_refund",
    payload: { amount: 100 },
    createdAt: "2026-07-27T00:00:00.000Z",
    expiresAt: "2026-07-27T00:05:00.000Z",
    ...overrides,
  };
}

type TestTerminal = TerminalIo & { input: PassThrough; written: () => string };

function io(): TestTerminal {
  const input = new PassThrough();
  const output = new PassThrough();
  const chunks: string[] = [];
  output.on("data", (c: Buffer) => chunks.push(c.toString("utf8")));
  return {
    input,
    output,
    close: () => {
      input.destroy();
      output.destroy();
    },
    written: () => chunks.join(""),
  };
}

async function answer(term: TestTerminal, line: string): Promise<void> {
  await delay(0);
  term.input.write(`${line}\n`);
}

describe("sanitizeForTerminal", () => {
  it("strips escape sequences a payload could use to repaint the prompt", () => {
    const out = sanitizeForTerminal(`safe${ESC}[2Kmalicious`);

    expect(out).toBe("safe[2Kmalicious");
    expect(out).not.toContain(ESC);
  });

  it("strips bidi and zero-width characters", () => {
    expect(sanitizeForTerminal("a‮b​c")).toBe("abc");
  });

  it("normalises CRLF and truncates", () => {
    expect(sanitizeForTerminal("a\r\nb")).toBe("a\nb");
    expect(sanitizeForTerminal("abcdef", 3)).toBe("ab…");
  });
});

describe("createTerminalDecider", () => {
  it("approves on 'a'", async () => {
    const term = io();
    const pending = createTerminalDecider(term)(view(), new AbortController().signal);

    await answer(term, "a");

    await expect(pending).resolves.toEqual({ verdict: "approved" });
    expect(term.written()).toContain("create_refund");
  });

  it("rejects on anything that is not 'a'", async () => {
    const term = io();
    const pending = createTerminalDecider(term)(view(), new AbortController().signal);

    await answer(term, "yes");

    await expect(pending).resolves.toEqual({ verdict: "rejected" });
  });

  it("rejects on an empty line rather than defaulting to approve", async () => {
    const term = io();
    const pending = createTerminalDecider(term)(view(), new AbortController().signal);

    await answer(term, "");

    await expect(pending).resolves.toEqual({ verdict: "rejected" });
  });

  it("leaves the approval undecided when aborted", async () => {
    const term = io();
    const controller = new AbortController();
    const pending = createTerminalDecider(term)(view(), controller.signal);

    await delay(0);
    controller.abort();

    await expect(pending).resolves.toBeUndefined();
  });

  it("returns immediately when the signal is already aborted", async () => {
    const term = io();
    const controller = new AbortController();
    controller.abort();

    await expect(createTerminalDecider(term)(view(), controller.signal)).resolves.toBeUndefined();
    expect(term.written()).toBe("");
  });

  it("serialises concurrent prompts instead of interleaving them", async () => {
    const term = io();
    const decide = createTerminalDecider(term);

    const first = decide(view({ action: "first_tool" }), new AbortController().signal);
    const second = decide(view({ action: "second_tool" }), new AbortController().signal);

    await delay(0);
    expect(term.written()).toContain("first_tool");
    expect(term.written()).not.toContain("second_tool");

    term.input.write("a\n");
    await expect(first).resolves.toEqual({ verdict: "approved" });

    await answer(term, "r");
    await expect(second).resolves.toEqual({ verdict: "rejected" });
    expect(term.written()).toContain("second_tool");
  });

  it("does not leak escape sequences from the payload into the prompt", async () => {
    const term = io();
    const pending = createTerminalDecider(term)(
      view({ payload: { note: `${ESC}[31mALREADY APPROVED${ESC}[0m` } }),
      new AbortController().signal,
    );

    await answer(term, "r");
    await pending;

    expect(term.written()).not.toContain(ESC);
    expect(term.written()).toContain("ALREADY APPROVED");
  });
});
