# Contributor Guide

`docket` handles issue leasing, isolated worktrees, prompt compilation, local gate verification, and PR creation while keeping you in control of the final diff.

## 1. Prerequisites

Run `docket doctor` to verify your local environment:

```bash
npx docket doctor
```

You need:
- `git`
- `gh` authenticated (`gh auth login`)
- `claude` or `codex` CLI installed

## 2. Claim & Implement an `agent-ready` Issue

```bash
npx docket grab owner/repo#42 --agent claude
# Or inside a cloned repo:
npx docket grab #42 --agent claude
```

Full GitHub issue URLs (`https://github.com/owner/repo/issues/42`) are also supported.

What happens locally:
1. **Fast-fail pre-check:** Aborts immediately if the issue is not `agent-ready` or is already leased by someone else.
2. **Atomic lease:** Posts `/claim` and waits for `github-actions[bot]` (`user.id === 41898282`) to confirm the lease.
3. **Isolated worktree:** Caches a bare mirror under `~/.docket/mirrors` and creates a fresh worktree under `~/.docket/workspaces` (never touching your current working directory).
4. **Self-correction loop:** Runs your chosen agent up to **3 attempts** (initial + 2 retries), feeding exact gate violations back if a check fails.
5. **Human `[y/N]` checkpoint:** Displays `git diff --stat` and asks for confirmation before pushing or opening a PR (pass `-y` to skip).
6. **Transparent disclosure:** Appends `Assisted-by: <agent> via docket` when `disclosure.append_trailer: true`.

## 3. Releasing or Cleaning Up

If you decide not to submit a PR (or decline the `[y/N]` prompt), release the lease so others can claim the issue:

```bash
npx docket release owner/repo#42
```

To clear all cached local worktrees:

```bash
npx docket clean
```
