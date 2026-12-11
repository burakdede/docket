# T-015: Implement `grab` and `release` CLI Commands with 2x Retry & `[y/N]` Checkpoint

- **Status:** `done`
- **Phase:** Phase 4: CLI Integration & E2E (Epic 3 / Story 3.3)
- **Depends On:** `T-011`, `T-012`, `T-013`, `T-014`
- **Unblocks:** `T-016`
- **Spec References:**
  - `docket_v1_0_technical_architecture_implementation_specification.md` §1 (Invariant 4: Contributor Accountability `[y/N]` Checkpoint, line 14)
  - §3 (Plane 1, lines 43–52; Invariant 9, line 84)
  - §6.7 (`grab` & `release` commands, lines 1168–1293)
  - §8 (Story 3.3, lines 1798–1800)

## Goal
Implement the `grab <issueUrl>` and `release <issueUrl>` commands orchestrating lease acquisition, worktree setup, base-ref config loading, dependency installation, the 3-attempt (initial + 2 self-correction) agent loop, `[y/N]` human diff review checkpoint, and PR creation.

## Files to Create / Modify
- `src/cli.ts`
- `tests/cli/grab-release.test.ts`

## Implementation Requirements
1. **`grab <issueUrl>`:**
   - Options: `--agent <name>` (default `"claude"`, must be `"claude" | "codex"`), `--max-turns <n>` (default `"25"`), `-y, --yes` (default `false`).
   - Parse URL, get authenticated GitHub user and repo default branch, call `acquireLease`.
   - Call `prepareIssueWorktree` and load `GateConfig` strictly from `upstream/<defaultBranch>`.
   - Run `config.setup.install_command` in `worktreePath` with `CI: "true"`.
   - Loop up to `maxAttempts = 3` (1 initial + 2 self-correction retries):
     - Compile `.docket/TASK.md` (with `retryFeedback` on attempts 2–3).
     - Run `runAgent`.
     - Run `git -C <worktreePath> add -N .` so untracked files are visible to `git diff`.
     - Run `runAllGates({ baseRef, trustBaseConfig: true, cwd: worktreePath })`.
     - If `report.passed`:
       - Print `git diff --stat` and `worktreePath`.
       - Unless `--yes`, prompt `\nHave you reviewed the diff and want to open this PR? [y/N]: ` via `node:readline/promises`. Any answer other than `y` aborts PR creation, preserves the worktree, and reminds the user of `docket release <issueUrl>`.
       - Call `commitPushAndCreatePr` and print PR URL.
     - If failed: format violations into `retryFeedback` for next attempt.
   - If all 3 attempts fail: preserve worktree, print recovery/release instructions, and `process.exit(1)`.
2. **`release <issueUrl>`:**
   - Parse URL, call `postReleaseComment`, call `removeIssueWorktree`, and log confirmation.

## Acceptance Criteria
- Unsupported `--agent` values fail fast with a clear error.
- Untracked files created by the agent are staged with `git add -N .` before `runAllGates`.
- Failed gate attempts feed exact violations back up to 2 retries (3 total attempts) and preserve the worktree if all fail.
- Passed gates require `[y/N]` confirmation unless `--yes` is passed; declining preserves the worktree without pushing or creating a PR.

## Verification Steps
```bash
npm run typecheck
npm run build
npm test -- tests/cli/grab-release.test.ts
```
