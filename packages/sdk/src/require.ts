import type { ApprovalRequestInput, ApprovalRequestView } from "@sentinel/shared";

import { gateFetch, type GateContext } from "./client.js";
import { ApprovalExpiredError, ApprovalPendingError, ApprovalRejectedError } from "./errors.js";

const MAX_WAIT_SECONDS = 30;

export interface RequireOptions {
  readonly waitSeconds?: number;
  readonly timeoutMs?: number;
  readonly poll?: boolean;
  readonly signal?: AbortSignal;
}

function settle(view: ApprovalRequestView): ApprovalRequestView {
  if (view.status === "approved") return view;
  if (view.status === "rejected") throw new ApprovalRejectedError(view);
  if (view.status === "expired") throw new ApprovalExpiredError(view);
  return view;
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function requireApproval(
  ctx: GateContext,
  input: ApprovalRequestInput,
  options: RequireOptions = {},
): Promise<ApprovalRequestView> {
  const created = await gateFetch(ctx, "/v1/approvals", {
    method: "POST",
    body: JSON.stringify(input),
  });

  if (created.status !== "pending" && created.status !== "escalated") return settle(created);
  if (options.poll === false) return created;

  const waitSeconds = Math.min(
    Math.max(options.waitSeconds ?? MAX_WAIT_SECONDS, 1),
    MAX_WAIT_SECONDS,
  );
  const deadline = options.timeoutMs !== undefined ? Date.now() + options.timeoutMs : undefined;

  let current = created;
  while (current.status === "pending" || current.status === "escalated") {
    if (options.signal?.aborted) throw new ApprovalPendingError(current);
    if (deadline !== undefined && Date.now() >= deadline) throw new ApprovalPendingError(current);

    // The server long-polls only a `pending` request; an `escalated` one returns
    // immediately, so back off client-side to avoid a hot loop.
    if (current.status === "escalated") await delay(waitSeconds * 1000, options.signal);

    current = await gateFetch(ctx, `/v1/approvals/${current.id}?wait=${waitSeconds}`);
  }

  return settle(current);
}
