# @sentinel/mcp-proxy

MCP-native approval gateway. **Phase 0/1: stub only.** This package exists to
reserve `apps/mcp-proxy` as a compiling placeholder so Phase 2 can start without
scaffolding friction. It boots a no-op MCP server and prints usage when run.

The real gateway is the product's key differentiator and lands in **Phase 2**
(PROJECT.md §3.2, §6 Fase 2). Nothing in this package intercepts calls or evaluates
policy today.

## Phase 2 contract (do not implement before Phase 2)

- **Dual-path approval** — a `tools/call` can be gated either inline (elicitation
  back to the caller) or out-of-band (async approval request resolved by a human),
  selected by policy.
- **Bidirectional relay** — the proxy sits between an MCP client and one or more
  upstream MCP servers, forwarding requests/responses transparently until a call
  matches a policy that requires approval.
- **`tools/call` interception** — only `tools/call` is gated; other MCP methods
  relay untouched. Interception hooks into the approval engine (Phase 1 API).
- **Transports** — support stdio and Streamable HTTP on both the client-facing and
  upstream-facing sides.
- **No credential passthrough** — the proxy never forwards caller credentials to
  upstreams; auth to upstreams is configured server-side (PROJECT.md §7).

## Current surface

- `createProxyServer()` — constructs a no-op `Server` (no capabilities, no handlers).
- CLI (`sentinel-mcp-proxy` / `pnpm start`) — prints usage and exits.

## Scripts

| Script           | Purpose           |
| ---------------- | ----------------- |
| `pnpm build`     | Bundle with tsup  |
| `pnpm start`     | Run the stub CLI  |
| `pnpm typecheck` | `tsc -b`          |
| `pnpm test`      | Vitest smoke test |
