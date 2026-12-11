# T-005: Implement Sequential Verification Runner & GateReport Generator

- **Status:** `todo`
- **Phase:** Phase 1: Deterministic Gate Engine (Epic 1 / Story 1.3)
- **Depends On:** `T-004`
- **Unblocks:** `T-012`, `T-014`
- **Spec References:**
  - `docket_v1_0_technical_architecture_implementation_specification.md` §6.3 (`src/gate/runner.ts`, lines 455–540)
  - §8 (Story 1.3, lines 1779–1781)

## Goal
Implement `runAllGates` to load gate configuration (optionally from the trusted base git ref), evaluate diff policies, sequentially execute verification commands, and emit a structured `GateReport`.

## Files to Create / Modify
- `src/gate/runner.ts`
- `tests/gate/runner.test.ts`

## Implementation Requirements
1. Export `GateReport` interface matching Spec §6.3:
   - `passed`, `head_sha`, `base_ref`, `files_changed`, `lines_added`, `bytes_added`, `violations`, `command_results`.
2. Implement `runAllGates(options: { baseRef: string; trustBaseConfig: boolean; cwd?: string; outputJsonPath?: string }): GateReport`:
   - Load config via `loadGateConfig({ fromGitRef: options.trustBaseConfig ? options.baseRef : undefined, cwd: options.cwd })`.
   - Resolve `head_sha` via `spawnSync("git", ["rev-parse", "HEAD"], ...)`.
   - Run `inspectGitDiff` and `evaluateDiffPolicy`.
   - Only if `violations.length === 0`, execute `config.verification.commands` sequentially using `spawnSync(cmd, { cwd: options.cwd, shell: true, encoding: "utf8", timeout: 5 * 60_000, env: { ...process.env, CI: "true" } })`.
   - Record `{ command, exit_code, output: combined.slice(-4000) }` for each executed command.
   - On non-zero exit (`res.status ?? 1 !== 0`), push `verification_command_failed` violation with `combined.slice(-1500)` and `break` immediately.
   - If `options.outputJsonPath` is set, write pretty-printed JSON (`JSON.stringify(report, null, 2)`) to disk.

## Acceptance Criteria
- Passing diff + passing commands returns `passed: true`, `violations: []`, and populated `command_results`.
- Diff policy violation skips `verification.commands` (`command_results: []`).
- Failing verification command stops subsequent commands and records `verification_command_failed`.
- `trustBaseConfig: true` ignores modified `.specify/gates.yml` in the working branch and uses `baseRef`.
- `outputJsonPath` writes a valid JSON `GateReport` file.

## Verification Steps
```bash
npm run typecheck
npm test -- tests/gate/runner.test.ts
```
