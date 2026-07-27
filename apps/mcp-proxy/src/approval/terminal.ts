import { createReadStream, createWriteStream } from "node:fs";
import { createInterface } from "node:readline";

import type { ApprovalRequestView, DecisionInput } from "@seal-dev/shared";

import { presentApproval } from "./present.js";

export const NO_TTY_MESSAGE =
  "no interactive terminal available for approval — run the proxy from a terminal, use an MCP client that supports elicitation, or switch to cloud mode for async approval";

// Anything the agent sends is hostile: strip C0/C1 controls and the bidi/zero-width
// range so a payload cannot move the cursor, repaint the prompt or hide text behind
// an escape sequence before a human answers.
const CONTROL_CHARS = new RegExp(
  "[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F" +
    "\u200B-\u200F\u2028-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]",
  "g",
);

const MAX_PROMPT_CHARS = 4000;

export function sanitizeForTerminal(text: string, maxLen = MAX_PROMPT_CHARS): string {
  const stripped = text.replace(/\r\n?/g, "\n").replace(CONTROL_CHARS, "");
  return stripped.length > maxLen ? `${stripped.slice(0, maxLen - 1)}…` : stripped;
}

export interface TerminalIo {
  readonly input: NodeJS.ReadableStream;
  readonly output: NodeJS.WritableStream;
  close(): void;
}

// stdin/stdout are the MCP channel in stdio mode, so the prompt goes to the
// controlling terminal instead. Returns undefined when there is none (CI, a daemon,
// a detached agent) — the caller must then fail closed rather than hang.
export function openControllingTerminal(): TerminalIo | undefined {
  const [inPath, outPath] =
    process.platform === "win32" ? ["\\\\.\\CONIN$", "\\\\.\\CONOUT$"] : ["/dev/tty", "/dev/tty"];
  try {
    const input = createReadStream(inPath);
    const output = createWriteStream(outPath);
    return {
      input,
      output,
      close: () => {
        input.destroy();
        output.destroy();
      },
    };
  } catch {
    return undefined;
  }
}

export type Decider = (
  view: ApprovalRequestView,
  signal: AbortSignal,
) => Promise<DecisionInput | undefined>;

function render(view: ApprovalRequestView): string {
  const body = sanitizeForTerminal(presentApproval(view));
  return `\n${"─".repeat(60)}\n${body}\n\n[a] approve   [r] reject   (anything else rejects)\n> `;
}

function readAnswer(io: TerminalIo, signal: AbortSignal): Promise<string | undefined> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: io.input, terminal: false });
    let settled = false;
    // rl.close() emits "close" synchronously, which re-enters finish; without the
    // guard that nested call resolves undefined before the real answer gets through.
    const finish = (value: string | undefined) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", onAbort);
      resolve(value);
      rl.close();
    };
    const onAbort = () => finish(undefined);
    if (signal.aborted) {
      finish(undefined);
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    rl.once("line", (line) => finish(line));
    rl.once("close", () => finish(undefined));
  });
}

export function createTerminalDecider(io: TerminalIo): Decider {
  let queue: Promise<unknown> = Promise.resolve();

  // Two agents can hit the gate at once; a shared terminal cannot show two prompts,
  // so serialise them instead of interleaving output on one screen.
  return (view, signal) => {
    const run = queue.then(async () => {
      if (signal.aborted) return undefined;
      io.output.write(render(view));
      const answer = await readAnswer(io, signal);
      if (answer === undefined) {
        io.output.write("\ntimed out — left pending\n");
        return undefined;
      }
      const approved = answer.trim().toLowerCase() === "a";
      io.output.write(approved ? "approved\n" : "rejected\n");
      return { verdict: approved ? "approved" : "rejected" } satisfies DecisionInput;
    });
    queue = run.catch(() => undefined);
    return run;
  };
}
