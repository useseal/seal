# @seal-dev/mcp-proxy

MCP-native approval gateway. A transparent proxy between an MCP client and one upstream
MCP server: it relays every method untouched — including the server→client requests
(`elicitation/create`, `sampling/createMessage`) that single-direction gateways drop — so
later phases can gate `tools/call` on the approval engine without changing the agent's code.

**Phase 3.5 (this package): relay + `tools/call` gating + async fallback + inline elicitation
approval + declarative `seal.config.ts`.**

## What works today

- **Transparent bidirectional relay** (`proxy/relay.ts`, `proxy/session.ts`) — a raw JSON-RPC
  message pump between two transports. Client capabilities propagate on `initialize` because the
  relay is transparent; server→client requests round-trip correctly (proven in `session.test.ts`).
- **`tools/call` interception** (`interceptor/`) — when a policy is configured, only `tools/call`
  is gated (all other methods relay untouched). Each call is evaluated against the Phase 1 approval
  API (`gate.require`, which runs the policy engine and audits): **approved** → forwarded upstream
  (with the reviewer's edited payload when present), **rejected/expired/error** → MCP error
  (fail-closed, deny). `tools/list` descriptions are sanitized (control/invisible characters
  stripped) to blunt tool-poisoning.
- **Inline elicitation approval** (`approval/inline.ts`, `approval/present.ts`) — when the client
  advertised the `elicitation` capability on `initialize`, a gated call is approved **in-session**:
  the proxy emits `elicitation/create` (proposal → context ordering) and awaits the response, bounded
  by the policy `timeout_s`. `accept` → submits an `approved` decision to Phase 1 and relays upstream;
  `decline`/`cancel`/timeout → deny. The decision is recorded through the same Phase 1 flow
  (Decision + AuditEvent) as a dashboard or Slack decision — one decision shape. Form mode requests
  **no** input fields, so no sensitive data is ever solicited (§7).
- **Async approval fallback** (`approval/async.ts`) — when the client can't approve inline, the proxy
  behaves per `SEAL_ASYNC_MODE`: **hold** (default) blocks the `tools/call` on the Phase 1
  long-poll until the decision lands (bounded by the policy `timeout_s`; expiry/reject → deny), then
  relays the approved (possibly edited) call upstream; **pending** returns a structured pending result
  with the approval id immediately so the agent can resume later via the SDK. No proxy-local state or
  timeout — the Phase 1 approval + timeout machinery is the single source of truth.
- **Upstream transports** (`transports/upstream.ts`) — stdio (spawns a local MCP server) and
  Streamable HTTP.
- **Client-facing transports** — stdio (`server/stdio.ts`, proxy launched by the client) and
  Streamable HTTP with per-session routing (`server/http.ts`).
- **Lifecycle** — a single, idempotent session close; send/transport errors tear the session down
  instead of hanging. The relay deliberately does not recursively close its peer (that double-close
  deadlocks teardown).

## Enabling policy gating

Set the Seal API credentials; without them the proxy runs as a pure relay (no gating):

```sh
export SEAL_API_URL=https://api.example.com
export SEAL_API_KEY=sk_...          # scopes: approvals:write, approvals:decide (inline)
export SEAL_POLICY_KEY=wire-transfers
export SEAL_ASYNC_MODE=hold         # hold (default) | pending
```

Inline elicitation approval submits decisions to `POST /v1/approvals/:id/decision`, which requires
the `approvals:decide` scope. Grant it only on keys used by a proxy that approves in-session; a
create-only key (`approvals:write`) still works for the async fallback paths.

## Declarative config (`seal.config.ts`)

Instead of the env/flag wiring, declare upstreams and their policy bindings in a typed config
file at the working directory. `.ts`, `.mjs`, `.js`, `.cjs`, and `.json` are all supported.

```ts
import { defineConfig } from "@seal-dev/mcp-proxy";

export default defineConfig({
  seal: {
    apiUrl: "https://api.example.com",
    apiKeyEnv: "SEAL_API_KEY", // env var holding the key — never the key itself
  },
  asyncMode: "hold", // hold (default) | pending
  upstreams: [
    {
      name: "github",
      transport: "stdio",
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-github"],
      envPassthrough: ["GITHUB_TOKEN"], // forwarded from the proxy's own env, server-side
      policyKey: "destructive-repo-ops",
    },
    {
      name: "payments",
      transport: "http",
      url: "https://payments.example.com/mcp",
      auth: { header: "authorization", valueEnv: "PAYMENTS_TOKEN" }, // resolved server-side
      policyKey: "high-value-payments",
    },
  ],
});
```

**Per-tool policy** — `policyKey` may be a single string (governs every `tools/call` the upstream
relays) or a map that gates each tool by its own policy:

```ts
policyKey: {
  default: "read-only",              // optional; applies to any tool not listed below
  overrides: {
    "git.push": "destructive-repo-ops",
    "git.reset": "destructive-repo-ops",
  },
},
```

A tool that resolves to no policy key (not in `overrides`, no `default` set) **fails closed** — the
call is denied, never relayed. A map with neither a `default` nor any override is rejected at boot.

Run it (one process fronts one upstream; pick by name when the config declares several):

```sh
seal-mcp-proxy                       # auto-discovers ./seal.config.* ; single upstream
seal-mcp-proxy --upstream github     # select an upstream by name
seal-mcp-proxy --config ./ci.config.ts --upstream payments --port 9000
```

**Precedence** (deterministic): an explicit `--config <path>` wins; otherwise a `seal.config.*`
discovered in the working directory is used; otherwise the proxy falls back to the legacy
`SEAL_*` env + `--upstream-*` flags. When a config file is used, the env/flag path is ignored
(except `--port`, which overrides the config `port`). A malformed config **fails to boot** with a
specific error — it never starts in a permissive state.

**Server-side upstream auth** (§7 confused-deputy): upstream credentials are named by env var
(`envPassthrough`, `auth.valueEnv`) and resolved from the proxy's own environment at startup —
never sourced from the calling agent. A missing referenced env var fails startup.

**Cloud (dashboard):** operators can register the same upstream + policy binding in the dashboard
(`Settings → MCP`, admin-gated, org-scoped) — the same config shape, persisted server-side.

## Usage

```sh
# stdio client-facing (the client launches the proxy), stdio upstream
seal-mcp-proxy --upstream-command node --upstream-arg ./my-mcp-server.js

# HTTP upstream
seal-mcp-proxy --upstream-url http://localhost:8080/mcp

# Streamable HTTP client-facing on :9000
seal-mcp-proxy --port 9000 --upstream-url http://localhost:8080/mcp
```

The flags above are the legacy fallback; prefer `seal.config.ts` (above) for real deployments.

## Known refinements (tracked for 3.2+)

- Inline approval elicitation is validated end-to-end over Streamable HTTP against a real MCP client:
  the gate's `elicitation/create` is associated with the in-flight `tools/call` via `relatedRequestId`
  so it streams on that request's SSE. Relaying an _upstream-initiated_ server→client request
  (an upstream that elicits/samples on its own) over HTTP still lacks that association and is a
  follow-up; it works today over stdio and is proven transport-agnostically via InMemory.
- No credential passthrough to upstreams (PROJECT.md §7) is enforced by construction; upstream auth
  is configured server-side via `envPassthrough` / `auth.valueEnv`.

## Scripts

| Script           | Purpose                     |
| ---------------- | --------------------------- |
| `pnpm build`     | Bundle with tsup            |
| `pnpm typecheck` | `tsc -b`                    |
| `pnpm test`      | Vitest (relay + transports) |
