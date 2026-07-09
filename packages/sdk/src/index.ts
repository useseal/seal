export const SDK_PACKAGE = "@sentinel/sdk" as const;

export { createGate } from "./client.js";
export type { Gate, GateOptions, GateContext, FetchLike } from "./client.js";
export type { RequireOptions } from "./require.js";
export type { AskResult } from "./ask.js";
export { verifyWebhook } from "./verify-webhook.js";
export type { WebhookHeaders } from "./verify-webhook.js";
export {
  GateError,
  GateApiError,
  ApprovalRejectedError,
  ApprovalExpiredError,
  ApprovalPendingError,
  WebhookVerificationError,
} from "./errors.js";

export {
  WEBHOOK_SIGNATURE_HEADER,
  WEBHOOK_TIMESTAMP_HEADER,
  WEBHOOK_ID_HEADER,
  verifySignature,
} from "@sentinel/shared";
export { ASK_ACTION, isAskAction } from "@sentinel/shared";
export type {
  ApprovalRequestInput,
  ApprovalRequestView,
  ApprovalStatus,
  AskInput,
  DecisionInput,
  Verdict,
  WebhookEvent,
  WebhookEventType,
} from "@sentinel/shared";
