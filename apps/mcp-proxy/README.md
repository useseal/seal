# @sentinel/mcp-proxy

MCP-native approval gateway. A transparent proxy between an MCP client and one upstream
MCP server: it relays every method untouched — including the server→client requests
(`elicitation/create`, `sampling/createMessage`) that single-direction gateways drop — so
later phases can gate `tools/call` on the approval engine without changing the agent's code.

**Phase 3.2 (this package): relay + `tools/call` gating.** The async hold/pending resume and inline
elicitation approval land in 3.3/3.4 (see `tasks/phase-3-mcp/`).

## What works today

- **Transparent bidirectional relay** (`proxy/relay.ts`, `proxy/session.ts`) — a raw JSON-RPC
  message pump between two transports. Client capabilities propagate on `initialize` because the
  relay is transparent; server→client requests round-trip correctly (proven in `session.test.ts`).
- **`tools/call` interception** (`interceptor/`) — when a policy is configured, only `tools/call`
  is gated (all other methods relay untouched). Each call is evaluated against the Phase 1 approval
  API (`gate.require`, which runs the policy engine and audits): **approved** → forwarded upstream,
  **rejected/expired/error** → MCP error (fail-closed, deny), **pending** → handed off to the async
  approval path (3.3; stubbed here as an approval-required response). `tools/list` descriptions are
  sanitized (control/invisible characters stripped) to blunt tool-poisoning.
- **Upstream transports** (`transports/upstream.ts`) — stdio (spawns a local MCP server) and
  Streamable HTTP.
- **Client-facing transports** — stdio (`server/stdio.ts`, proxy launched by the client) and
  Streamable HTTP with per-session routing (`server/http.ts`).
- **Lifecycle** — a single, idempotent session close; send/transport errors tear the session down
  instead of hanging. The relay deliberately does not recursively close its peer (that double-close
  deadlocks teardown).

## Enabling policy gating

Set the Sentinel API credentials; without them the proxy runs as a pure relay (no gating):

```sh
export SENTINEL_API_URL=https://api.example.com
export SENTINEL_API_KEY=sk_...          # scope: approvals:write
export SENTINEL_POLICY_KEY=wire-transfers
```

Per-tool policy mapping and file-based configuration arrive in 3.5.

## Usage

```sh
# stdio client-facing (the client launches the proxy), stdio upstream
sentinel-mcp-proxy --upstream-command node --upstream-arg ./my-mcp-server.js

# HTTP upstream
sentinel-mcp-proxy --upstream-url http://localhost:8080/mcp

# Streamable HTTP client-facing on :9000
sentinel-mcp-proxy --port 9000 --upstream-url http://localhost:8080/mcp
```

CLI flags are minimal by design; declarative configuration (`sentinel.config.ts`) arrives in 3.5.

## Known refinements (tracked for 3.2+)

- Streamable HTTP server→client requests currently route to the standalone SSE stream; associating
  them with the originating request's stream (`relatedRequestId`) is a follow-up validated against a
  real HTTP client.
- No credential passthrough to upstreams (PROJECT.md §7) is enforced by construction; upstream auth
  is configured server-side in 3.5.

## Scripts

| Script           | Purpose                     |
| ---------------- | --------------------------- |
| `pnpm build`     | Bundle with tsup            |
| `pnpm typecheck` | `tsc -b`                    |
| `pnpm test`      | Vitest (relay + transports) |
