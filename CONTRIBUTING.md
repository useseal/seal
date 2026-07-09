# Contributing

Thanks for your interest in improving Sentinel's open-source SDK and MCP proxy.

## Development setup

This is a pnpm monorepo (Node ≥ 22).

```sh
pnpm install
pnpm build        # build all packages
pnpm typecheck    # tsc across the workspace
pnpm test         # vitest (Postgres-backed tests are skipped unless DATABASE_URL is set)
pnpm lint         # eslint
pnpm format       # prettier --write
```

The open-source packages live in `packages/sdk` and `apps/mcp-proxy` (with
shared code in `packages/shared`, bundled into the published artifacts). The
`apps/api`, `apps/dashboard`, and `apps/docs` packages are the private cloud
apps and are not part of the OSS release.

## Pull requests

- Branch off `develop`, one branch per change.
- Use [Conventional Commits](https://www.conventionalcommits.org/) for commit
  and PR titles.
- Keep `tsc`, eslint, prettier, and tests green before opening a PR.
- Every bug fix should land with a test that would have caught it.

## Releases

`@sentinel/sdk` and `@sentinel/mcp-proxy` are published from the
[`Release` workflow](./.github/workflows/release.yml), triggered by pushing a
semver tag (`vX.Y.Z`). Bump the `version` in both `packages/sdk/package.json`
and `apps/mcp-proxy/package.json`, tag the release, and CI runs
`pnpm publish` for both packages. The `/v1` API contract stays semver-safe.

## Reporting security issues

See [SECURITY.md](./SECURITY.md) — do not file security reports as public issues.

## License

By contributing, you agree that your contributions are licensed under the
[Apache License 2.0](./LICENSE).
