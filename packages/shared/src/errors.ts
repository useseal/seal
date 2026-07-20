/**
 * Base domain error as a discriminated union. Each API-border failure maps to one
 * of these `kind`s, keeping error handling exhaustive and type-safe (PROJECT.md §7).
 */
export type DomainErrorKind =
  | "not_found"
  | "forbidden"
  | "validation"
  | "conflict"
  | "rate_limited"
  | "payment_required"
  | "unauthorized"
  | "service_unavailable"
  | "internal";

export interface DomainError {
  readonly kind: DomainErrorKind;
  readonly message: string;
  /** Optional machine-readable details (e.g. Zod issues, offending field). */
  readonly details?: unknown;
}

export function domainError(
  kind: DomainErrorKind,
  message: string,
  details?: unknown,
): DomainError {
  return details === undefined ? { kind, message } : { kind, message, details };
}

export const notFound = (message = "Not found", details?: unknown): DomainError =>
  domainError("not_found", message, details);
export const forbidden = (message = "Forbidden", details?: unknown): DomainError =>
  domainError("forbidden", message, details);
export const validationError = (message = "Validation failed", details?: unknown): DomainError =>
  domainError("validation", message, details);
export const conflict = (message = "Conflict", details?: unknown): DomainError =>
  domainError("conflict", message, details);
export const rateLimited = (message = "Rate limited", details?: unknown): DomainError =>
  domainError("rate_limited", message, details);
export const paymentRequired = (message = "Payment required", details?: unknown): DomainError =>
  domainError("payment_required", message, details);
export const unauthorized = (message = "Unauthorized", details?: unknown): DomainError =>
  domainError("unauthorized", message, details);
export const serviceUnavailable = (
  message = "Service unavailable",
  details?: unknown,
): DomainError => domainError("service_unavailable", message, details);
export const internalError = (message = "Internal error", details?: unknown): DomainError =>
  domainError("internal", message, details);

/** Maps a domain error kind to an HTTP status for the API layer. */
export const HTTP_STATUS_BY_KIND: Record<DomainErrorKind, number> = {
  not_found: 404,
  forbidden: 403,
  validation: 422,
  conflict: 409,
  rate_limited: 429,
  payment_required: 402,
  unauthorized: 401,
  service_unavailable: 503,
  internal: 500,
};
