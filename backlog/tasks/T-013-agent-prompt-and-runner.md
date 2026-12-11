# T-013: Implement Prompt Compiler & Sandboxed Agent Runner

- **Status:** `done`
- **Phase:** Phase 3: Local Workspace & Agent Runner (Epic 3 / Story 3.3)
- **Depends On:** `T-003`
- **Unblocks:** `T-015`
- **Spec References:**
  - `docket_v1_0_technical_architecture_implementation_specification.md` §3 (Invariant 9: Prompt Injection & Human Accountability, line 84)
  - §6.6 (`src/agent/adapters.ts`, lines 860–991)
  - §8 (Story 3.3, lines 1798–1800)

## Goal
Implement `compileTaskPrompt` with `<untrusted_issue_spec>` prompt-injection isolation and `runAgent` adapters for `claude` and `codex` with strict tool allowlists, turn caps, and timeouts.

## Files to Create / Modify
- `src/agent/adapters.ts`
- `tests/agent/adapters.test.ts`

## Implementation Requirements
1. Export `SupportedAgent = "claude" | "codex"`.
2. Implement `compileTaskPrompt(params)`:
   - Read `.specify/memory/constitution.md` from `worktreePath` if present, otherwise use fallback guidance.
   - Write `<worktreePath>/.docket/TASK.md` containing:
     - Prompt-injection warning to treat `<untrusted_issue_spec>` strictly as functional requirements.
     - Repository constitution.
     - Deterministic gate boundaries (`max_files_changed`, `max_lines_added`, `max_bytes_added`, `allowed_paths`, `forbidden_paths`, `require_tests_modified`, `verification.commands`).
     - `<untrusted_issue_spec>` block wrapping `issueTitle` and `issueBody`.
     - Optional `retryFeedback` section including `git diff --stat <baseRef>` and previous gate violations/command output.
3. Implement `runAgent({ agent, worktreePath, taskPath, maxTurns?, timeoutMs? })`:
   - Default `timeoutMs = 20 * 60_000`, `maxTurns = 25`.
   - For `claude`: invoke `claude -p ... --allowedTools <allowlist> --max-turns <n>` where `<allowlist>` matches Spec §6.6 (`Read,Edit,Write,Glob,Grep,Bash(npm test:*),Bash(npm run:*),Bash(pnpm:*),Bash(pytest:*),Bash(cargo test:*),Bash(go test:*),Bash(git status),Bash(git diff:*)`).
   - For `codex`: invoke `codex exec --full-auto ...`.
   - Throw descriptive error if `res.status !== 0`.

## Acceptance Criteria
- `compileTaskPrompt` writes `.docket/TASK.md` with `<untrusted_issue_spec>` delimiters, gate limits, and constitution text.
- Retry compilation includes `git diff --stat` and exact violation feedback.
- `runAgent` constructs exact CLI arguments for both `claude` and `codex` and throws on non-zero exit/timeout.

## Verification Steps
```bash
npm run typecheck
npm test -- tests/agent/adapters.test.ts
```
