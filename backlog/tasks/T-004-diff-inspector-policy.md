# T-004: Implement Hardened Git Diff Inspector & Policy Evaluator

- **Status:** `done`
- **Phase:** Phase 1: Deterministic Gate Engine (Epic 1 / Story 1.2)
- **Depends On:** `T-003`
- **Unblocks:** `T-005`
- **Spec References:**
  - `docket_v1_0_technical_architecture_implementation_specification.md` §3 (Invariant 7: Byte, Mode & Rename Tamper Resistance, line 82)
  - §6.2 (`src/gate/diff.ts`, lines 307–453)
  - §8 (Story 1.2, lines 1776–1778)

## Goal
Implement `inspectGitDiff` and `evaluateDiffPolicy` to deterministically inspect git diffs without rename tricks and enforce file, line, byte, mode, binary, path, and test-modification policies.

## Files to Create / Modify
- `src/gate/diff.ts`
- `tests/gate/diff.test.ts`

## Implementation Requirements
1. Export `DiffEntry` and `GateViolation` interfaces matching Spec §6.2.
2. Implement `inspectGitDiff(baseRef: string, cwd?: string): DiffEntry[]`:
   - Run `git diff --numstat --no-renames <baseRef>...HEAD` via `execFileSync` (return `[]` if empty).
   - Run `git diff --raw --no-renames <baseRef>...HEAD` and extract new file modes (`120000` for symlinks, `160000` for submodules).
   - Run `git diff --unified=0 --no-renames --no-color <baseRef>...HEAD` with `maxBuffer: 10 * 1024 * 1024` and sum `Buffer.byteLength(line.slice(1), "utf8")` for added lines (`+` excluding `+++`) per `+++ b/<path>`.
   - Detect binary files via `addedStr === "-" || deletedStr === "-"` and set `added`/`deleted` to `0` for binary entries.
3. Implement `evaluateDiffPolicy(entries: DiffEntry[], config: GateConfig): GateViolation[]`:
   - Return `[{ rule: "empty_diff", ... }]` immediately if `entries.length === 0`.
   - Enforce `max_files_changed`, `max_lines_added`, `max_bytes_added`.
   - Use `picomatch(..., { dot: true })` for `allowed_paths`, `forbidden_paths`, and `test_patterns`.
   - Enforce `allow_symlinks` (`entry.isSymlink`), `allow_submodules` (`entry.isSubmodule`), `allow_binary_files` (`entry.isBinary`).
   - Evaluate `forbidden_paths` **before** `allowed_paths` (if a path matches both, `forbidden_paths` wins).
   - Enforce `require_tests_modified` when at least one changed file must match `test_patterns`.

## Acceptance Criteria
- Unit tests using real temporary git repositories verify:
  - Empty diff produces `empty_diff` violation.
  - Rename-heavy diff with `--no-renames` counts both delete and add accurately.
  - Symlinks (`mode 120000`) and submodules (`mode 160000`) are flagged when disallowed.
  - Binary files (`-` in numstat) are flagged when `allow_binary_files: false`.
  - A single-line >32 KB minified dump passes `max_lines_added` but fails `max_bytes_added`.
  - `forbidden_paths` takes precedence over `allowed_paths` (including dotfiles like `.github/workflows/x.yml`).
  - Missing test changes fail `require_tests_modified` when `true`.

## Verification Steps
```bash
npm run typecheck
npm test -- tests/gate/diff.test.ts
```
