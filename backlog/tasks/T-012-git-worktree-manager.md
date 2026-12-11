# T-012: Implement Bare Mirror, Worktree & Disclosure Trailer Manager

- **Status:** `done`
- **Phase:** Phase 3: Local Workspace & Agent Runner (Epic 3 / Story 3.2)
- **Depends On:** `T-005`
- **Unblocks:** `T-014`, `T-015`
- **Spec References:**
  - `docket_v1_0_technical_architecture_implementation_specification.md` §1 (Invariant 4: Contributor Accountability + Disclosure, line 14)
  - §6.5 (`src/git/worktree.ts`, lines 694–858)
  - §8 (Story 3.2, lines 1795–1797)

## Goal
Implement bare-mirror caching under `~/.docket/mirrors`, isolated `git worktree` lifecycle management under `~/.docket/workspaces`, `.git/info/exclude` injection for `.docket/`, and accountable PR creation with `Assisted-by` trailers.

## Files to Create / Modify
- `src/git/worktree.ts`
- `tests/git/worktree.test.ts`

## Implementation Requirements
1. Implement `getWorktreePath(owner, repo, issueNumber)` returning `~/.docket/workspaces/<owner>-<repo>-issue-<n>`.
2. Implement `prepareIssueWorktree({ owner, repo, defaultBranch, issueNumber, contributorLogin })`:
   - Ensure `~/.docket/mirrors/<owner>` and `~/.docket/workspaces` exist.
   - Ensure fork exists via `gh repo fork <owner>/<repo> --remote=false`.
   - Clone bare mirror (`git clone --bare`) if absent, then fetch `--prune` `+refs/heads/*:refs/remotes/upstream/*`.
   - Clean any prior worktree via `removeIssueWorktree` and create fresh worktree on branch `docket/issue-<n>` off `upstream/<defaultBranch>`.
   - Add `fork` remote (`https://github.com/<contributorLogin>/<repo>.git`).
   - Resolve `git rev-parse --git-dir` and append `.docket/` to `<gitDir>/info/exclude` (idempotently) so `.docket/TASK.md` never appears in `git status`.
3. Implement `getDiffSummaryForReview(worktreePath, baseRef)` returning `git diff --stat <baseRef>...HEAD`.
4. Implement `commitPushAndCreatePr(params)`:
   - Delete `<worktreePath>/.docket` before `git add -A`.
   - Commit with `fix: resolve #<n> (<title>)` + optional `\n\nAssisted-by: <agentName> via docket` trailer when `appendTrailer` is `true`.
   - Push via `git push --force-with-lease fork HEAD:<branchName>`.
   - Create PR via `gh pr create` with `Closes #<n>`, local pre-flight report summary (`files_changed`, `lines_added`, `bytes_added`, `command_results`), and optional `Assisted-by` trailer.
5. Implement `removeIssueWorktree(owner, repo, issueNumber)` and `cleanAllWorktrees()`.

## Acceptance Criteria
- `.docket/TASK.md` inside a prepared worktree does not show up in `git status --short`.
- Re-running `prepareIssueWorktree` for the same issue cleanly resets the worktree and branch.
- `commitPushAndCreatePr` removes `.docket/`, formats commit and PR trailers accurately when `appendTrailer: true`, and omits them when `false`.
- `cleanAllWorktrees` removes all workspace directories and returns the count.

## Verification Steps
```bash
npm run typecheck
npm test -- tests/git/worktree.test.ts
```
