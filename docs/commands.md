# CLI Command Reference

All commands support `--help` and respect `NO_COLOR` / non-TTY environments.

## `docket preview`

Run `docket preview owner/repo` with an authenticated GitHub CLI before adding the workflow. It reads the 50 newest public PRs, including drafts. Change the sample with `--limit` or inspect links, dates, authors, assignments and CI metadata with `--json`.

Open the linked issues to check overlapping work. A different assignee today cannot tell you who had permission when the PR opened. Incomplete links or assignment lists appear as gaps. Preview writes nothing to GitHub and sends no data to Docket.

## `docket doctor`

Checks `git --version`, `gh auth status`, and local `claude` / `codex` availability. Exits `1` if `git`, `gh`, or both coding agents are missing.

## `docket init`

The current generator is for legacy installations. Avoid enabling its workflows on a new project.

```bash
docket init [--workflows] [-y, --yes]
```

Scaffolds `.specify/gates.yml` and `.specify/memory/constitution.md` (without overwriting an existing constitution). Auto-detects Node (`package.json`), Python (`pyproject.toml`), Rust (`Cargo.toml`), and Go (`go.mod`).

- In an interactive TTY, prompts to confirm `install_command`, `verification.commands`, `duration_minutes`, and workflow installation.
- `--workflows`: Copies [`docket-lease.yml`](../templates/docket-lease.yml), [`docket-verify.yml`](../templates/docket-verify.yml), and [`docket-label.yml`](../templates/docket-label.yml) into `.github/workflows/`.
- `-y, --yes`: Accepts detected defaults without prompts.

## `docket verify`

```bash
docket verify --base origin/main
docket verify --base origin/main --trust-project --evidence "Count changed from 0 to 2"
```

Inspect the candidate before approving commands. Verification includes nonignored working files and preserves partial staging. The latest candidate stays in a private local Git ref. Keep secrets out of the working tree.

- Use `--trust-base-config` to read policy from the base commit. This flag alone never runs commands.
- Use `--trust-project` each time you approve the project and its commands. They run in a fresh shallow checkout with a temporary home and a minimal environment. This is no sandbox. Commands still have your operating system permissions. Include dependency setup in approved commands when needed.
- Use `--json` for one report or `--output <path>` to save it outside the candidate. Keep sensitive data out of output and evidence.

Exit 4 means a policy or command failed. Exit 6 means commands await approval. Without configured tests, inspect the unchecked list before drawing conclusions.

## `docket grab`

The legacy agent flow can push a branch. Use manual review while the new ownership checks are in development.

```bash
docket grab <issue> --trust-project [--agent claude|codex] [--max-turns <n>] [-y, --yes]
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

## `docket inspect` and `docket list`

Use an authenticated GitHub CLI. Both commands read directly from GitHub.

```sh
docket list owner/repo --state available
docket inspect owner/repo#42 --json
docket inspect owner/repo#42 --format markdown
```

List reads issues with Docket status labels. Inspect refreshes the issue, human instructions, author permissions, assignments and closing links. Read the [action meanings](./invitations.md#agent-handoff) before delegating. An unavailable GitHub read stops work with exit 5.

## Local agent results

Docket checks client capabilities before sending a task. Codex uses a workspace-write sandbox and a separate final answer file. Claude Code uses structured output with its existing tool permissions. A missing or malformed answer stops the run. Review the working tree even after an interruption. Reported checks are contributor statements.
