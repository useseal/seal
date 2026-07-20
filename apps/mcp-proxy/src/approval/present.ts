import type { ApprovalRequestView } from "@seal-dev/shared";

export function presentApproval(view: ApprovalRequestView): string {
  const lines: string[] = [
    `Approve tool call \`${view.action}\`?`,
    "",
    "Arguments:",
    stringify(view.payload),
  ];
  if (view.context && Object.keys(view.context).length > 0) {
    lines.push("", "Context:", stringify(view.context));
  }
  return lines.join("\n");
}

function stringify(value: unknown): string {
  return JSON.stringify(value, null, 2);
}
