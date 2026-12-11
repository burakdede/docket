# T-014: Implement `doctor`, `init`, `verify`, and `clean` CLI Commands

- **Status:** `todo`
- **Phase:** Phase 4: CLI Integration & E2E (Epic 1 & 3 / Stories 1.3, 3.3)
- **Depends On:** `T-005`, `T-006`, `T-012`
- **Unblocks:** `T-015`
- **Spec References:**
  - `docket_v1_0_technical_architecture_implementation_specification.md` §6.7 (`src/cli.ts`, lines 993–1167, 1294–1306)
  - §8 (Stories 1.3 & 3.3, lines 1779–1781, 1798–1800)

## Goal
Implement the `doctor`, `init`, `verify`, and `clean` subcommands in `src/cli.ts` using `commander` with deterministic exit codes and ecosystem auto-detection.

## Files to Create / Modify
- `src/cli.ts`
- `tests/cli/commands.test.ts`

## Implementation Requirements
1. **`doctor`:**
   - Check `git --version` and `gh auth status` via `execFileSync`.
   - Check `claude --version` and `codex --version` via `spawnSync`.
   - Set `process.exitCode = 1` if git, gh auth, or both coding agents are missing.
2. **`init`:**
   - Auto-detect `package.json` (`typecheck`, `lint`, `test` scripts), `pyproject.toml`, `Cargo.toml`, `go.mod`, or fallback to `npm test`.
   - Create `.specify/memory` and `.github/workflows` directories.
   - Write `.specify/gates.yml` with detected `install_command`, `verification.commands`, and `allowed_paths`.
   - Write `.specify/memory/constitution.md` only if it does not already exist.
   - Print instructions for adding `docket-lease.yml`, `docket-verify.yml`, and `docket-label.yml` to `.github/workflows/`.
3. **`verify`:**
   - Options: `--base <ref>` (default `"origin/main"`), `--trust-base-config` (default `false`), `--output <path>`.
   - Call `runAllGates`; exit `1` with structured `[rule] message` output on failure, or exit `0` with file/line/byte summary on pass.
4. **`clean`:**
   - Call `cleanAllWorktrees()` and log `Removed <count> workspace(s).`.
5. **Global error handling:**
   - `program.parseAsync().catch(...)` logging `Error: <message>` and exiting `1`.

## Acceptance Criteria
- `docket init` generates valid `.specify/gates.yml` (passing `GateConfigSchema`) across Node, Python, Rust, and Go repo fixtures without clobbering an existing `constitution.md`.
- `docket verify --base <ref>` exits `0` on valid changes and `1` with structured violations on gate failure.
- `docket clean` removes cached workspaces and reports count.

## Verification Steps
```bash
npm run typecheck
npm run build
npm test -- tests/cli/commands.test.ts
```
