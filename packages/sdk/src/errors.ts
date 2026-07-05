import type { ApprovalRequestView } from "@sentinel/shared";

export class GateError extends Error {}

export class GateApiError extends GateError {
  readonly status: number;
  readonly body: unknown;
  constructor(status: number, message: string, body?: unknown) {
    super(message);
    this.name = "GateApiError";
    this.status = status;
    this.body = body;
  }
}

export class ApprovalRejectedError extends GateError {
  readonly approval: ApprovalRequestView;
  readonly feedback: string | null;
  constructor(approval: ApprovalRequestView) {
    super("Approval was rejected");
    this.name = "ApprovalRejectedError";
    this.approval = approval;
    this.feedback = approval.feedback ?? null;
  }
}

export class ApprovalExpiredError extends GateError {
  readonly approval: ApprovalRequestView;
  constructor(approval: ApprovalRequestView) {
    super("Approval expired before a decision was made");
    this.name = "ApprovalExpiredError";
    this.approval = approval;
  }
}

export class ApprovalPendingError extends GateError {
  readonly approval: ApprovalRequestView;
  constructor(approval: ApprovalRequestView) {
    super("Approval is still pending after the wait budget elapsed");
    this.name = "ApprovalPendingError";
    this.approval = approval;
  }
}

export class WebhookVerificationError extends GateError {
  constructor(message: string) {
    super(message);
    this.name = "WebhookVerificationError";
  }
}
