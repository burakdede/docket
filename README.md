# docket

**Spec-first, lease-protected, human-accountable open-source contributions for AI coding agents.**

`docket` is a zero-infrastructure CLI and GitHub Actions protocol. GitHub Issues act as the atomic lock manager, [`.specify/gates.yml`](./docs/configuration.md) defines deterministic boundaries, a local `[y/N]` diff checkpoint enforces human accountability, and a [split-plane CI pipeline](./docs/architecture.md) verifies fork PRs before maintainers review them.

## Quick Start

**Requirements:** Node.js `>= 24.0.0`, `git`, authenticated `gh` CLI, and `claude` or `codex`.

- **Maintainers** ([full guide](./docs/maintainers.md)):
  ```bash
  npx docket init --workflows
  ```
- **Contributors** ([full guide](./docs/contributors.md)):
  ```bash
  npx docket doctor
  npx docket grab https://github.com/owner/repo/issues/42 --agent claude
  ```

## CLI Commands

- [`docket doctor`](./docs/commands.md#docket-doctor) — Verify `git`, `gh auth status`, and local `claude`/`codex` CLIs.
- [`docket init`](./docs/commands.md#docket-init) — Interactive setup (or `--yes`) for `.specify/gates.yml`, constitution, and `.github/workflows/`.
- [`docket verify`](./docs/commands.md#docket-verify) — Run deterministic diff and test gates against a base git ref.
- [`docket grab`](./docs/commands.md#docket-grab) — Acquire lease, isolate worktree, run agent (up to 3 attempts), review diff (`[y/N]`), and open PR.
- [`docket release`](./docs/commands.md#docket-release) — Post `/release` and clean up the local worktree.
- [`docket clean`](./docs/commands.md#docket-clean) — Remove all cached worktrees under `~/.docket/workspaces`.
- [`docket completion`](./docs/commands.md#docket-completion) — Generate `bash`, `zsh`, or `fish` autocomplete scripts.

## Documentation

- [Maintainer Guide](./docs/maintainers.md) — Labels, `.specify/gates.yml`, split-plane workflows, and drive-by protection
- [Contributor Guide](./docs/contributors.md) — Claiming issues, self-correction retries, `[y/N]` review, and disclosure trailers
- [CLI Command Reference](./docs/commands.md) — Flags, exit codes, and examples
- [Configuration Reference](./docs/configuration.md) — Full `.specify/gates.yml` schema and policy precedence
- [Architecture & Security](./docs/architecture.md) — Three trust planes and nine security invariants
- [Contributing to docket](./CONTRIBUTING.md) — Local development, testing, and release workflow
