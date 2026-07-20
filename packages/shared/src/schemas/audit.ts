import { z } from "zod";

import { AuditEventType } from "./enums.js";
import { JsonObject } from "./json.js";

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

export const AuditQuery = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  agent: z.string().optional(),
  action: z.string().optional(),
  type: AuditEventType.optional(),
  after: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(500),
  format: z.enum(["json", "csv"]).default("json"),
  verify: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
});
export type AuditQuery = z.infer<typeof AuditQuery>;
