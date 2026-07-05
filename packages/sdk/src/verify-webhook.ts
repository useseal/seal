import {
  verifySignature,
  WebhookEvent,
  WEBHOOK_SIGNATURE_HEADER,
  WEBHOOK_TIMESTAMP_HEADER,
  type VerifyOptions,
} from "@sentinel/shared";

import { WebhookVerificationError } from "./errors.js";

export type WebhookHeaders =
  Headers | Record<string, string | string[] | undefined> | { get(name: string): string | null };

function readHeader(headers: WebhookHeaders, name: string): string | undefined {
  if (typeof (headers as { get?: unknown }).get === "function") {
    return (headers as { get(n: string): string | null }).get(name) ?? undefined;
  }
  const record = headers as Record<string, string | string[] | undefined>;
  const value = record[name] ?? record[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

export function verifyWebhook(
  rawBody: string,
  headers: WebhookHeaders,
  secret: string,
  options?: VerifyOptions,
): WebhookEvent {
  const signature = readHeader(headers, WEBHOOK_SIGNATURE_HEADER);
  const timestamp = readHeader(headers, WEBHOOK_TIMESTAMP_HEADER);
  if (!signature || !timestamp) {
    throw new WebhookVerificationError("Missing webhook signature headers");
  }
  if (!verifySignature(secret, timestamp, rawBody, signature, options)) {
    throw new WebhookVerificationError("Invalid webhook signature");
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    throw new WebhookVerificationError("Webhook body is not valid JSON");
  }

  const parsed = WebhookEvent.safeParse(payload);
  if (!parsed.success) throw new WebhookVerificationError("Malformed webhook payload");
  return parsed.data;
}
