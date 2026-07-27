import { randomUUID } from "node:crypto";

import {
  APPROVAL_TRANSITIONS,
  evaluate,
  FAIL_CLOSED_VERDICT,
  type ApprovalRequestInput,
  type ApprovalRequestView,
  type ApprovalStatus,
  type DecisionInput,
  type PolicyDefinition,
  type PolicyInput,
  type PolicyResult,
} from "@seal-dev/shared";

import type { Decider } from "../approval/terminal.js";
import type { ApprovalGate } from "../interceptor/tools-call.js";

export const DEFAULT_LOCAL_TTL_SECONDS = 300;

// The interceptor reads `error.message` off a rejected gate call and turns it into the
// JSON-RPC error shown to the agent; a non-Error rejection would silently degrade to
// "Denied". CloudGate rejects with Error subclasses, so LocalGate must too.
export type LocalGateErrorKind = "not_found" | "conflict" | "rejected" | "expired";

export class LocalGateError extends Error {
  readonly kind: LocalGateErrorKind;
  constructor(kind: LocalGateErrorKind, message: string) {
    super(message);
    this.name = "LocalGateError";
    this.kind = kind;
  }
}

export interface LocalGateOptions {
  readonly policies: Readonly<Record<string, PolicyDefinition>>;
  readonly defaultTtlSeconds?: number;
  readonly now?: () => number;
  readonly decider?: Decider;
  readonly onEvent?: (event: LocalGateEvent) => void;
}

export type LocalGateEvent =
  | {
      readonly type: "policy.evaluated";
      readonly view: ApprovalRequestView;
      readonly verdict: PolicyResult["verdict"];
      readonly policyKey: string;
      readonly applied: boolean;
    }
  | { readonly type: "approval.created"; readonly view: ApprovalRequestView }
  | { readonly type: "approval.decided"; readonly view: ApprovalRequestView }
  | { readonly type: "approval.expired"; readonly view: ApprovalRequestView };

export interface LocalApproval {
  readonly view: ApprovalRequestView;
  readonly verdict: PolicyResult["verdict"];
}

export interface LocalGate extends ApprovalGate {
  get(approvalId: string): LocalApproval | undefined;
  list(): readonly LocalApproval[];
}

interface Entry {
  view: ApprovalRequestView;
  abort: AbortController;
  verdict: PolicyResult["verdict"];
  expiresAtMs: number | undefined;
  waiters: ((view: ApprovalRequestView) => void)[];
  timer: NodeJS.Timeout | undefined;
}

function toPolicyInput(input: ApprovalRequestInput): PolicyInput {
  return {
    action: input.action,
    payload: input.payload,
    ...(input.agent !== undefined ? { agent: input.agent } : {}),
    ...(input.context !== undefined ? { context: input.context } : {}),
  };
}

export function createLocalGate(options: LocalGateOptions): LocalGate {
  const now = options.now ?? Date.now;
  const entries = new Map<string, Entry>();

  const emit = (event: LocalGateEvent) => options.onEvent?.(event);

  const settle = (entry: Entry, status: ApprovalStatus, patch: Partial<ApprovalRequestView>) => {
    if (entry.timer) clearTimeout(entry.timer);
    entry.timer = undefined;
    entry.abort.abort();
    entry.view = { ...entry.view, ...patch, status };
    emit(
      status === "expired"
        ? { type: "approval.expired", view: entry.view }
        : { type: "approval.decided", view: entry.view },
    );
    const waiters = entry.waiters;
    entry.waiters = [];
    for (const resolve of waiters) resolve(entry.view);
  };

  const armExpiry = (entry: Entry) => {
    if (entry.expiresAtMs === undefined) return;
    const ms = entry.expiresAtMs - now();
    if (ms <= 0) {
      settle(entry, "expired", {});
      return;
    }
    entry.timer = setTimeout(() => settle(entry, "expired", {}), ms);
    entry.timer.unref?.();
  };

  // Fire-and-forget: require() must return the pending view immediately so the caller
  // can wait() on it, while the human is asked out of band. A decider that declines to
  // answer leaves the approval pending, and the expiry timer settles it fail-closed.
  const askDecider = (entry: Entry) => {
    const decider = options.decider;
    if (!decider) return;
    void decider(entry.view, entry.abort.signal)
      .then((decision) => {
        if (!decision || entry.view.status !== "pending") return;
        settle(entry, decision.verdict === "approved" ? "approved" : "rejected", {
          feedback: decision.feedback ?? null,
          editedPayload: decision.editedPayload ?? null,
        });
      })
      .catch(() => {
        if (entry.view.status === "pending") settle(entry, "rejected", { feedback: null });
      });
  };

  return {
    require(input: ApprovalRequestInput): Promise<ApprovalRequestView> {
      const policy = options.policies[input.policyKey];
      const result: PolicyResult = policy
        ? evaluate(policy, toPolicyInput(input))
        : { verdict: FAIL_CLOSED_VERDICT, matchedRuleIndex: -1, applied: false, trace: [] };

      const ttlSeconds =
        policy?.approvers.timeoutSeconds ?? options.defaultTtlSeconds ?? DEFAULT_LOCAL_TTL_SECONDS;
      const createdAtMs = now();
      const settled = result.verdict !== "require_approval";
      const expiresAtMs = settled ? undefined : createdAtMs + ttlSeconds * 1000;

      const view: ApprovalRequestView = {
        id: randomUUID(),
        status: result.verdict === "allow" ? "approved" : settled ? "rejected" : "pending",
        action: input.action,
        payload: input.payload,
        ...(input.context !== undefined ? { context: input.context } : {}),
        createdAt: new Date(createdAtMs).toISOString(),
        expiresAt: expiresAtMs === undefined ? null : new Date(expiresAtMs).toISOString(),
        unresolvedPolicyKey: policy ? null : input.policyKey,
      };

      const entry: Entry = {
        view,
        abort: new AbortController(),
        verdict: result.verdict,
        expiresAtMs,
        waiters: [],
        timer: undefined,
      };
      entries.set(view.id, entry);
      emit({
        type: "policy.evaluated",
        view,
        verdict: result.verdict,
        policyKey: input.policyKey,
        applied: result.applied,
      });
      emit({ type: "approval.created", view });
      if (entry.view.status !== "pending") emit({ type: "approval.decided", view: entry.view });
      if (!settled) {
        armExpiry(entry);
        askDecider(entry);
      }

      if (entry.view.status === "rejected") {
        return Promise.reject(new LocalGateError("rejected", "Approval was rejected"));
      }
      return Promise.resolve(entry.view);
    },

    wait(approvalId: string): Promise<ApprovalRequestView> {
      const entry = entries.get(approvalId);
      if (!entry) {
        return Promise.reject(new LocalGateError("not_found", `No local approval ${approvalId}`));
      }
      if (entry.view.status !== "pending") return Promise.resolve(entry.view);
      return new Promise((resolve) => entry.waiters.push(resolve));
    },

    decide(approvalId: string, input: DecisionInput): Promise<ApprovalRequestView> {
      const entry = entries.get(approvalId);
      if (!entry) {
        return Promise.reject(new LocalGateError("not_found", `No local approval ${approvalId}`));
      }

      const target: ApprovalStatus = input.verdict === "approved" ? "approved" : "rejected";
      if (!APPROVAL_TRANSITIONS[entry.view.status].includes(target)) {
        return Promise.reject(
          new LocalGateError("conflict", `Cannot decide an approval that is ${entry.view.status}`),
        );
      }

      settle(entry, target, {
        feedback: input.feedback ?? null,
        editedPayload: input.editedPayload ?? null,
      });
      return Promise.resolve(entry.view);
    },

    get(approvalId: string): LocalApproval | undefined {
      const entry = entries.get(approvalId);
      return entry ? { view: entry.view, verdict: entry.verdict } : undefined;
    },

    list(): readonly LocalApproval[] {
      return [...entries.values()].map((e) => ({ view: e.view, verdict: e.verdict }));
    },
  };
}
