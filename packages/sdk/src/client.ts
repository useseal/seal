import {
  ApprovalRequestView,
  type ApprovalRequestInput,
  type AskInput,
  type DecisionInput,
} from "@seal-dev/shared";

import { askHuman, type AskResult } from "./ask.js";
import { decideApproval } from "./decide.js";
import { GateApiError } from "./errors.js";
import { requireApproval, waitForApproval, type RequireOptions } from "./require.js";
import { resumeApproval } from "./resume.js";

export type FetchLike = typeof fetch;

export interface GateOptions {
  readonly apiKey: string;
  readonly baseUrl: string;
  readonly fetch?: FetchLike;
}

export interface GateContext {
  readonly apiKey: string;
  readonly baseUrl: string;
  readonly fetch: FetchLike;
}

export interface Gate {
  require(input: ApprovalRequestInput, options?: RequireOptions): Promise<ApprovalRequestView>;
  ask(input: AskInput, options?: RequireOptions): Promise<AskResult>;
  wait(approvalId: string, options?: RequireOptions): Promise<ApprovalRequestView>;
  decide(approvalId: string, input: DecisionInput): Promise<ApprovalRequestView>;
  resume(approvalId: string): Promise<ApprovalRequestView>;
}

export async function gateFetch(
  ctx: GateContext,
  path: string,
  init: RequestInit = {},
): Promise<ApprovalRequestView> {
  const res = await ctx.fetch(`${ctx.baseUrl}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${ctx.apiKey}`,
      "content-type": "application/json",
      accept: "application/json",
      ...init.headers,
    },
  });

  const text = await res.text();
  let json: unknown;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = text;
  }

  if (!res.ok) throw new GateApiError(res.status, `Gate API responded ${res.status}`, json);

  const parsed = ApprovalRequestView.safeParse(json);
  if (!parsed.success) {
    throw new GateApiError(res.status, "Malformed approval response from Gate API", json);
  }
  return parsed.data;
}

export function createGate(options: GateOptions): Gate {
  if (!options.apiKey) throw new Error("createGate: apiKey is required");
  if (!options.baseUrl) throw new Error("createGate: baseUrl is required");

  const resolvedFetch = options.fetch ?? globalThis.fetch;
  if (typeof resolvedFetch !== "function") {
    throw new Error("createGate: no global fetch available; pass options.fetch");
  }

  const ctx: GateContext = {
    apiKey: options.apiKey,
    baseUrl: options.baseUrl.replace(/\/+$/, ""),
    fetch: resolvedFetch,
  };

  return {
    require: (input, opts) => requireApproval(ctx, input, opts),
    ask: (input, opts) => askHuman(ctx, input, opts),
    wait: (approvalId, opts) => waitForApproval(ctx, approvalId, opts),
    decide: (approvalId, input) => decideApproval(ctx, approvalId, input),
    resume: (approvalId) => resumeApproval(ctx, approvalId),
  };
}
