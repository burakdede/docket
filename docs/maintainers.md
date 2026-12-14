# Maintainer Guide

`docket` lets maintainers accept AI-assisted contributions without reviewing unverified diffs, spam PRs, or multi-issue sprawl.

## 1. Initialize Your Repository

Run the interactive setup in your repository root:

```bash
docket init --workflows
```

This creates:
- [`.specify/gates.yml`](./configuration.md) — Deterministic diff caps, path allowlists/denylists, and verification commands.
- `.specify/memory/constitution.md` — Repository coding conventions injected into every agent prompt.
- `.github/workflows/docket-lease.yml` — Atomic `/claim` and `/release` lease state machine.
- `.github/workflows/docket-verify.yml` — Read-only fork PR verification and `test-receipt.json` emitter.
- `.github/workflows/docket-label.yml` — Default-branch governance, SHA pinning, and `ready-to-merge` labeler.

## 2. Create Required Labels

Ensure these labels exist in your GitHub repository:
- `agent-ready` — Signals an issue is scoped and open for `/claim`.
- `leased` — Applied automatically by `docket-lease.yml` while a contributor holds a lease.
- `ready-to-merge` — Applied automatically by `docket-label.yml` when all gates pass.

## 3. Drive-By PR Protection

In [`.specify/gates.yml`](./configuration.md):
- `lease.enforce_on_labeled_issues: true` rejects PRs targeting `agent-ready` issues unless `pr.user.login` holds an active bot-verified lease.
- `lease.auto_close_unleased_prs: true` automatically comments with `docket grab` instructions and closes unleased drive-by PRs.

## 4. Reviewing Verified PRs

When `docket-label.yml` applies `ready-to-merge`, the PR is guaranteed to have:
1. Passed all base-branch `verification.commands` on the exact `head_sha` (verified via [SHA pinning](./architecture.md#core-security-invariants)).
2. Modified no protected manifests or `.github/` / `.specify/` files.
3. Stayed within `max_files_changed`, `max_lines_added`, `max_bytes_added`, and `allowed_paths`.
4. Referenced exactly one issue via `Closes #<num>` held by the PR author.

## Distribution

Use the [local build](../README.md#local-development). Release CI checks the tag and package without publishing. Registry installation is pending verification of the npm scope.
