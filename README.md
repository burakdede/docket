# docket

**Stop AI drive-by PRs. Ship spec-verified contributions.**

AI coding agents made opening pull requests free — and reviewing them expensive.

- **For Maintainers:** Stop drowning in unvetted diffs, duplicate attempts on the same issue, broken tests, and workflow tampering. `docket` turns GitHub Issues into an atomic lock manager and enforces [`.specify/gates.yml`](./docs/configuration.md) in [zero-trust CI](./docs/architecture.md) before a PR ever hits your review queue.
- **For Contributors:** Stop wasting tokens on already-claimed issues or getting PRs closed over hidden repo rules. `docket` locks the issue for you, isolates work in a clean `git worktree`, auto-retries failed checks, and requires your `[y/N]` sign-off with transparent `Assisted-by` disclosure.

Zero servers. Zero databases. Powered by GitHub Issues, GitHub Actions, and Node.js `>= 24`.

## Local development

The unscoped npm package belongs to another project. Build this checkout with Node.js 24 and run the local executable.

```bash
npm ci --ignore-scripts
npm run build
node dist/cli.js --version
```

Use `node dist/cli.js` in place of `docket` in the examples below.

**Maintainers** ([full guide](./docs/maintainers.md)) — add `.specify/gates.yml` and the split-plane workflows:

```bash
docket init --workflows
```

**Contributors** ([full guide](./docs/contributors.md)) — check your setup and claim an `agent-ready` issue:

```bash
docket doctor
docket grab owner/repo#42 --agent claude
```

> Inside a cloned repo? `docket grab #42` auto-expands `owner/repo` from your git remote. Full GitHub issue URLs work too.

## Commands

- [`docket doctor`](./docs/commands.md#docket-doctor) — Verify `git`, `gh auth status`, and `claude`/`codex` availability
- [`docket init`](./docs/commands.md#docket-init) — Interactive setup (or `-y`) for gates, constitution, and `.github/workflows/`
- [`docket verify`](./docs/commands.md#docket-verify) — Run deterministic diff, byte, mode, and test gates
- [`docket grab`](./docs/commands.md#docket-grab) — Lease issue, isolate worktree, run agent (up to 3 attempts), review diff (`[y/N]`), open PR
- [`docket release`](./docs/commands.md#docket-release) — Release an active lease and keep the local worktree
- [`docket clean`](./docs/commands.md#docket-clean) — Preview and confirm safe removals under `~/.docket/workspaces`
- [`docket completion`](./docs/commands.md#docket-completion) — Generate `bash`, `zsh`, or `fish` autocomplete scripts

## Documentation & License

- [Maintainer Guide](./docs/maintainers.md) · [Contributor Guide](./docs/contributors.md) · [CLI Reference](./docs/commands.md)
- [Configuration (`.specify/gates.yml`)](./docs/configuration.md) · [Architecture & Security](./docs/architecture.md) · [Contributing](./CONTRIBUTING.md) · [MIT License](./LICENSE)

See [invitation policy](./docs/invitations.md) for the GitHub App under development.
