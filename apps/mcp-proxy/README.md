# @sentinel/mcp-proxy

MCP-native approval gateway. A transparent proxy between an MCP client and one upstream
MCP server: it relays every method untouched — including the server→client requests
(`elicitation/create`, `sampling/createMessage`) that single-direction gateways drop — so
later phases can gate `tools/call` on the approval engine without changing the agent's code.

**Phase 3.1 (this package): core transport + relay only.** Policy evaluation, `tools/call`
interception, and the approval paths land in 3.2+ (see `tasks/phase-3-mcp/`).

## What works today

- **Transparent bidirectional relay** (`proxy/relay.ts`, `proxy/session.ts`) — a raw JSON-RPC
  message pump between two transports. Client capabilities propagate on `initialize` because the
  relay is transparent; server→client requests round-trip correctly (proven in `session.test.ts`).
- **Upstream transports** (`transports/upstream.ts`) — stdio (spawns a local MCP server) and
  Streamable HTTP.
- **Client-facing transports** — stdio (`server/stdio.ts`, proxy launched by the client) and
  Streamable HTTP with per-session routing (`server/http.ts`).
- **Lifecycle** — a single, idempotent session close; send/transport errors tear the session down
  instead of hanging. The relay deliberately does not recursively close its peer (that double-close
  deadlocks teardown).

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
