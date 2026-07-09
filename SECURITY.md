# Security Policy

## Reporting a vulnerability

Please report security vulnerabilities privately. **Do not open a public issue
for a security report.**

Email **security@sentinel.dev** (or, until that inbox is live, open a private
GitHub Security Advisory on this repository). Include:

- a description of the issue and its impact,
- steps to reproduce (a proof of concept if possible),
- affected package(s) and version(s).

We aim to acknowledge a report within 3 business days and to provide a
remediation timeline after triage. Please give us a reasonable window to ship a
fix before any public disclosure.

## Scope

The open-source artifacts in this repository:

- `@sentinel/sdk` — the client SDK,
- `@sentinel/mcp-proxy` — the self-hostable MCP approval gateway.

The hosted cloud service (dashboard/API) is out of scope for this file; report
issues affecting the hosted product to the same address.

## Supported versions

Until the first stable release, only the latest published version of each
package receives security fixes.

## Handling credentials

The proxy resolves upstream credentials from its own server-side environment
(`envPassthrough`, `auth.valueEnv`) and never from the calling agent. Never
commit secrets to a `sentinel.config.*` file — reference environment variables
by name instead.
