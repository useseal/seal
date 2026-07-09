import { z } from "zod";

export const RETENTION_MIN_DAYS = 1;
export const RETENTION_MAX_DAYS = 3650;

export const RETENTION_REDACTED_MARKER = { "sentinel:redacted": true } as const;

export const RetentionInput = z.object({
  retentionDays: z.number().int().min(RETENTION_MIN_DAYS).max(RETENTION_MAX_DAYS).nullable(),
});
export type RetentionInput = z.infer<typeof RetentionInput>;

export const RetentionView = z.object({
  retentionDays: z.number().int().nullable(),
  updatedAt: z.string().datetime().nullable(),
});
export type RetentionView = z.infer<typeof RetentionView>;
