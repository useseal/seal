# @sentinel/sdk

Client SDK for the Sentinel approval API. Wrap a risky agent action in a human approval gate with a single call.

- ESM + CJS, ships type declarations, tree-shakeable (`sideEffects: false`).
- The `require`/`resume` path uses only `fetch` — runs on Node ≥18 and edge runtimes.
- `verifyWebhook` uses `crypto`; import it only where a Node/WebCrypto runtime is available (tree-shaken out of the client path when unused).

## Install

```sh
npm install @sentinel/sdk
```

## Gate an action

```ts
import { createGate, ApprovalRejectedError } from "@sentinel/sdk";

const gate = createGate({
  apiKey: process.env.SENTINEL_API_KEY!,
  baseUrl: "https://api.sentinel.dev",
});

try {
  const approval = await gate.require({
    action: "refund.issue",
    payload: { customerId: "cus_123", amountCents: 5000 },
    context: { reason: "Customer reported a duplicate charge." },
    policyKey: "refunds",
  });
  // resolves only once approved (auto or by a human reviewer)
  await issueRefund(approval.payload);
} catch (err) {
  if (err instanceof ApprovalRejectedError) {
    console.log("Reviewer rejected:", err.feedback);
  } else {
    throw err;
  }
}
```

`require()` resolves when the request is `approved`, and throws a typed error otherwise:

| Outcome                      | Thrown                                       |
| ---------------------------- | -------------------------------------------- |
| `rejected`                   | `ApprovalRejectedError` (carries `feedback`) |
| `expired`                    | `ApprovalExpiredError`                       |
| still pending at `timeoutMs` | `ApprovalPendingError`                       |

### Options

```ts
gate.require(input, {
  waitSeconds: 30, // per long-poll cycle (server caps at 30)
  timeoutMs: 300_000, // overall budget; omit to poll until a decision
  poll: false, // return the pending handle instead of waiting (use with webhooks/resume)
  signal, // AbortSignal
});
```

## Ask a human (human-as-tool)

When the agent needs a human's judgement as **information** — not a yes/no gate — use `gate.ask()`.
It resolves to the exact text the reviewer typed once they answer (in the dashboard or Slack).

```ts
import { createGate, ApprovalRejectedError } from "@sentinel/sdk";

const { answer } = await gate.ask({
  question: "What's the customer's refund reason?",
  policyKey: "asks", // a policy that routes questions to human reviewers
  context: { ticketId: "T-4821" },
});
// `answer` is the reviewer's free text.
```

`ask()` resolves once answered; a declined question throws `ApprovalRejectedError`, and an unanswered
one follows the same expiry/timeout errors as `require()` — it never fabricates an answer.

## Resume a suspended workflow

```ts
const current = await gate.resume(approvalId);
```

## Verify a webhook

```ts
import { verifyWebhook, WebhookVerificationError } from "@sentinel/sdk";

app.post("/webhooks/sentinel", async (req, res) => {
  const raw = await readRawBody(req);
  try {
    const event = verifyWebhook(raw, req.headers, process.env.SENTINEL_WEBHOOK_SECRET!);
    // event.type: "approval.approved" | "approval.rejected" | ...
  } catch (err) {
    if (err instanceof WebhookVerificationError) return res.status(400).end();
    throw err;
  }
});
```

Signature scheme and header names are shared verbatim with the server, so verification always matches issuance.
