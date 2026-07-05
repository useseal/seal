import { createHmac, timingSafeEqual } from "node:crypto";

export const WEBHOOK_SIGNATURE_VERSION = "v1";
export const WEBHOOK_DEFAULT_TOLERANCE_SECONDS = 300;

export function signPayload(secret: string, timestamp: string, body: string): string {
  const mac = createHmac("sha256", secret).update(`${timestamp}.${body}`, "utf8").digest("hex");
  return `${WEBHOOK_SIGNATURE_VERSION}=${mac}`;
}

export interface VerifyOptions {
  readonly toleranceSeconds?: number;
  readonly nowMs?: number;
}

export function verifySignature(
  secret: string,
  timestamp: string,
  body: string,
  signature: string,
  options: VerifyOptions = {},
): boolean {
  const tolerance = options.toleranceSeconds ?? WEBHOOK_DEFAULT_TOLERANCE_SECONDS;
  const nowSeconds = Math.floor((options.nowMs ?? Date.now()) / 1000);

  const ts = Number(timestamp);
  if (!Number.isInteger(ts) || Math.abs(nowSeconds - ts) > tolerance) return false;

  return safeEqual(signPayload(secret, timestamp, body), signature);
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}
