import { z } from "zod";

import { AuditEventType } from "./enums.js";
import { JsonObject } from "./json.js";

/**
 * Append-only audit record with a chained hash (PROJECT.md §5, task 1.1).
 * `hash = sha256(prevHash + canonicalize(data))`. Never updated or deleted.
 */
export const AuditEventView = z.object({
  id: z.string().uuid(),
  seq: z.number().int().nonnegative(),
  type: AuditEventType,
  actor: z.string(),
  data: JsonObject,
  prevHash: z.string(),
  hash: z.string(),
  createdAt: z.string().datetime(),
});
export type AuditEventView = z.infer<typeof AuditEventView>;

/** Query params for the audit export endpoint (task 1.12): `GET /v1/audit`. */
export const AuditQuery = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  agent: z.string().optional(),
  action: z.string().optional(),
  format: z.enum(["json", "csv"]).default("json"),
});
export type AuditQuery = z.infer<typeof AuditQuery>;
