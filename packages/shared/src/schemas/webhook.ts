import { z } from "zod";

import { ApprovalStatus, Verdict } from "./enums.js";
import { JsonObject } from "./json.js";

/**
 * Signed webhook payload delivered to client endpoints on decision (task 1.9).
 * Signature is an HMAC-SHA256 over the raw body; header names are fixed below.
 */
export const WEBHOOK_SIGNATURE_HEADER = "x-sentinel-signature" as const;
export const WEBHOOK_TIMESTAMP_HEADER = "x-sentinel-timestamp" as const;
export const WEBHOOK_ID_HEADER = "x-sentinel-webhook-id" as const;

export const webhookEventTypeValues = [
  "approval.approved",
  "approval.rejected",
  "approval.expired",
  "approval.escalated",
] as const;
export const WebhookEventType = z.enum(webhookEventTypeValues);
export type WebhookEventType = z.infer<typeof WebhookEventType>;

export const WebhookEndpointInput = z.object({
  url: z.string().url(),
  events: z.array(WebhookEventType).min(1),
});
export type WebhookEndpointInput = z.infer<typeof WebhookEndpointInput>;

export const WebhookEndpointView = z.object({
  id: z.string().uuid(),
  url: z.string(),
  events: z.array(WebhookEventType),
  enabled: z.boolean(),
  createdAt: z.string().datetime(),
});
export type WebhookEndpointView = z.infer<typeof WebhookEndpointView>;

export const WebhookEvent = z.object({
  id: z.string().uuid(),
  type: WebhookEventType,
  createdAt: z.string().datetime(),
  data: z.object({
    approvalId: z.string().uuid(),
    status: ApprovalStatus,
    verdict: Verdict.nullable(),
    action: z.string(),
    payload: JsonObject,
    feedback: z.string().nullable(),
  }),
});
export type WebhookEvent = z.infer<typeof WebhookEvent>;
