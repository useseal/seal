# Security Policy

## Reporting a vulnerability

Please report security vulnerabilities privately. **Do not open a public issue
for a security report.**

Open a [private security advisory](https://github.com/useseal/seal/security/advisories/new)
on this repository, or email **security@useseal.dev**. Include:

- a description of the issue and its impact,
- steps to reproduce (a proof of concept if possible),
- affected package(s) and version(s).

We aim to acknowledge a report within 3 business days and to provide a
remediation timeline after triage. Please give us a reasonable window to ship a
fix before any public disclosure.

## Scope

The open-source artifacts in this repository:

- `@seal-dev/sdk` — the client SDK,
- `@seal-dev/mcp-proxy` — the MCP approval gateway.

The hosted service at [useseal.dev](https://useseal.dev) is not in this
repository, but report issues affecting it through the same channels.

## Supported versions

Until the first stable release, only the latest published version of each
package receives security fixes.

## Handling credentials

The proxy resolves upstream credentials from its own server-side environment
(`envPassthrough`, `auth.valueEnv`) and never from the calling agent. Never
commit secrets to a `seal.config.*` file — reference environment variables
by name instead.
