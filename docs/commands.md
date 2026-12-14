# CLI Command Reference

All commands support `--help` and respect `NO_COLOR` / non-TTY environments.

## `docket preview`

Run `docket preview owner/repo` with an authenticated GitHub CLI before installing the App. It reads the 50 newest public PRs, including drafts. Change the sample with `--limit` or inspect links, dates, authors, assignments and CI metadata with `--json`.

Open the linked issues to check overlapping work. A different assignee today cannot tell you who had permission when the PR opened. Incomplete links or assignment lists appear as gaps. Preview writes nothing to GitHub and sends no data to Docket.

## `docket doctor`

Checks `git --version`, `gh auth status`, and local `claude` / `codex` availability. Exits `1` if `git`, `gh`, or both coding agents are missing.

## `docket init`

```bash
docket init [--workflows] [-y, --yes]
```

Scaffolds `.specify/gates.yml` and `.specify/memory/constitution.md` (without overwriting an existing constitution). Auto-detects Node (`package.json`), Python (`pyproject.toml`), Rust (`Cargo.toml`), and Go (`go.mod`).

- In an interactive TTY, prompts to confirm `install_command`, `verification.commands`, `duration_minutes`, and workflow installation.
- `--workflows`: Copies [`docket-lease.yml`](../templates/docket-lease.yml), [`docket-verify.yml`](../templates/docket-verify.yml), and [`docket-label.yml`](../templates/docket-label.yml) into `.github/workflows/`.
- `-y, --yes`: Accepts detected defaults without prompts.

## `docket verify`

```bash
docket verify [--base <ref>] [--trust-base-config] [--output <path>] [--json]
```

Evaluates diff policies ([`src/gate/diff.ts`](../src/gate/diff.ts)) and sequentially executes `verification.commands` ([`src/gate/runner.ts`](../src/gate/runner.ts)).

- `--base <ref>`: Base git ref to diff against (default: `origin/main`).
- `--trust-base-config`: Reads `.specify/gates.yml` strictly from `--base` via `git show`.
- `--output <path>`: Writes JSON `GateReport` to `<path>`.
- `--json`: Prints JSON `GateReport` to stdout.
- Exits `0` on pass, `1` on policy or command failure.

## `docket grab`

```bash
docket grab <issue> [--agent claude|codex] [--max-turns <n>] [-y, --yes]
```

`<issue>` accepts `owner/repo#42`, `#42` (auto-resolved from local `upstream`/`origin` git remote), or a full GitHub issue URL.

1. Fast-fail checks issue labels (`agent-ready`) and bot-verified lease state (`user.id === 41898282`).
2. Posts `/claim` and polls with stepped backoff until `github-actions[bot]` confirms the lease.
3. Updates bare mirror (`~/.docket/mirrors`), creates isolated `git worktree` (`~/.docket/workspaces`), and hides `.docket/` via `--git-common-dir` `info/exclude`.
4. Runs `setup.install_command` and executes up to **3 attempts** (initial + 2 self-correction retries) with `<untrusted_issue_spec>` isolation.
5. Displays colorized `git diff --stat` and prompts `[y/N]` (unless `-y, --yes`) before committing, pushing with `--force-with-lease`, and opening the PR with `Closes #<num>` and `Assisted-by` trailers.

## `docket release`

```bash
docket release <issue>
```

Accepts `owner/repo#42`, `#42`, or a full GitHub issue URL. Posts `/release` on the issue and keeps the local worktree. Preparing the same issue again resumes its branch.

## `docket clean`

Preview eligible worktrees under `~/.docket/workspaces` and confirm removal in a terminal. Set `DOCKET_HOME` to change the storage location.

Cleanup skips modified, untracked and ignored files, including local prompts. It also skips commits absent from the local upstream and fork tracking refs. Branches survive removal. Without a terminal, a pending confirmation exits with code 6.

## `docket completion`

```bash
docket completion <bash|zsh|fish>
```

Prints shell autocomplete script for subcommands, flags, and option values:

```bash
docket completion zsh >> ~/.zshrc
docket completion bash >> ~/.bashrc
docket completion fish > ~/.config/fish/completions/docket.fish
```
