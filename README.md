# docket

**Spec-first, lease-protected, human-accountable open-source contributions for AI coding agents.**

`docket` is a zero-infrastructure CLI and GitHub Actions protocol that resolves the asymmetric friction between AI-equipped contributors and open-source maintainers:

- **Atomic Issue Leasing:** GitHub Issues and `github-actions[bot]` (`user.id === 41898282`) enforce exclusive, time-boxed leases on `agent-ready` issues.
- **Deterministic Gate Boundaries:** [`.specify/gates.yml`](./templates/gates.yml) enforces file, line, UTF-8 byte, mode (symlinks/submodules/binaries), path allowlist/denylist, and test-modification caps.
- **Human Accountability:** `docket grab` runs up to 2 self-correction retries locally, displays `git diff --stat`, requires `[y/N]` confirmation before opening a PR, and appends `Assisted-by: <agent> via docket` disclosure trailers.
- **Zero-Trust Split-Plane CI:** Fork PRs are verified in read-only isolation ([`docket-verify.yml`](./templates/docket-verify.yml)) and governed on the default branch via SHA-pinned `workflow_run` ([`docket-label.yml`](./templates/docket-label.yml)).

## Requirements

- **Node.js** `>= 24.0.0`
- **Git** & **GitHub CLI** (`gh` authenticated via `gh auth login`)
- At least one local coding agent CLI: `claude` or `codex`

## Quick Start

### 1. Maintainer Setup

Initialize `.specify/gates.yml`, `.specify/memory/constitution.md`, and the three GitHub Actions workflows in your repository:

```bash
npx docket init --workflows
```

Create the `agent-ready` and `leased` / `ready-to-merge` labels in your repository, customize [`.specify/gates.yml`](./docs/configuration.md), and label scoped issues with `agent-ready`.

### 2. Contributor Workflow

Verify your local toolchain, then claim and implement an `agent-ready` issue:

```bash
npx docket doctor
npx docket grab https://github.com/owner/repo/issues/42 --agent claude
```

If you need to abandon a claimed issue:

```bash
npx docket release https://github.com/owner/repo/issues/42
```

## CLI Reference

| Command | Description |
| :--- | :--- |
| `docket doctor` | Check `git`, `gh auth status`, and local `claude`/`codex` availability |
| `docket init [--workflows]` | Scaffold `.specify/gates.yml`, constitution, and optional `.github/workflows/` |
| `docket verify [--base <ref>] [--trust-base-config] [--json]` | Run deterministic diff and test gates locally or in CI |
| `docket grab <issueUrl> [--agent claude\|codex] [--max-turns <n>] [-y]` | Acquire lease, isolate worktree, run agent (up to 3 attempts), review diff, open PR |
| `docket release <issueUrl>` | Post `/release` and remove the local issue worktree |
| `docket clean` | Remove all cached worktrees under `~/.docket/workspaces` |
| `docket completion <bash\|zsh\|fish>` | Print shell autocomplete script |

### Shell Autocomplete

```bash
# Zsh
docket completion zsh >> ~/.zshrc

# Bash
docket completion bash >> ~/.bashrc

# Fish
docket completion fish > ~/.config/fish/completions/docket.fish
```

## Documentation

- [Architecture & Security Trust Planes](./docs/architecture.md)
- [Configuration Reference (`.specify/gates.yml`)](./docs/configuration.md)
- [Contributing Guide](./CONTRIBUTING.md)
- [v1.0 Technical Specification](./docket_v1_0_technical_architecture_implementation_specification.md)
