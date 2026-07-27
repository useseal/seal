# `oss-root/` — root files for the generated public repo

Not part of this workspace. Nothing here is built, linted, typechecked or imported by
the private monorepo; `pnpm-workspace.yaml` does not list this directory.

These are the files that must sit at the **root of the public repository**, which is
generated from this one by `git filter-repo` (see
[`docs/oss-split-plan.md`](../docs/oss-split-plan.md) phase B and
[`docs/oss-public-surface.md`](../docs/oss-public-surface.md)). The filter maps this
directory onto the root:

```
--path oss-root --path-rename oss-root/:
```

They exist as separate copies because the private versions name the private apps
(`apps/api`, `apps/dashboard`, `apps/docs`) and cannot be shared byte-for-byte. Every
other root file the public repo needs — `LICENSE`, `NOTICE`, `SECURITY.md`,
`CONTRIBUTING.md`, `tsconfig.base.json`, `tsconfig.eslint.json`, `.gitignore`,
`.npmrc`, `.nvmrc`, `.node-version`, `.prettierrc.json`, `.prettierignore` — is
identical in both and is selected by path directly.

| File                       | Differs from the private root because                                       |
| -------------------------- | --------------------------------------------------------------------------- |
| `README.md`                | the private one is the monorepo map; this one is the pitch                  |
| `package.json`             | no `db:*` scripts, no `lefthook`, no `better-auth` peer rule, no `jsx-a11y` |
| `pnpm-workspace.yaml`      | only `packages/*` and `apps/mcp-proxy`                                      |
| `tsconfig.json`            | no `./apps/api` reference                                                   |
| `eslint.config.js`         | no `apps/docs` ignore, no `apps/dashboard` rule blocks                      |
| `vitest.config.ts`         | projects and coverage thresholds point at the public layout                 |
| `.github/workflows/ci.yml` | self-contained; no dashboard typecheck, no `RUN_INTEGRATION` Postgres       |

## Before seeding, verify

- **`README.md` describes local mode, which phase A delivers.** Re-read it against
  what A actually shipped — the config example, the flags and the CLI invocation must
  be real. It is the first thing anyone sees.
- **`vitest.config.ts` thresholds point at `packages/shared/src/policy/**` and
  `packages/shared/src/audit/hash.ts`.** Those paths only exist after A1. Seeding
  before A1 fails the coverage step.
- **`pnpm-lock.yaml` is not here on purpose.** The private lockfile resolves every app
  dependency and must not ship. Generate the public one once at seed time and commit
  it to the public repo only; the B4 sync job regenerates it whenever any of the three
  packages' `package.json` changes.
