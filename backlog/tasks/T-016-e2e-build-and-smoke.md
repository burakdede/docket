# T-016: End-to-End Build, Package & Smoke Verification

- **Status:** `done`
- **Phase:** Phase 4: CLI Integration & E2E (Release Readiness)
- **Depends On:** `T-010`, `T-015`
- **Unblocks:** None (Final Release Gate)
- **Spec References:**
  - `docket_v1_0_technical_architecture_implementation_specification.md` §2, §5, §6.7, §8

## Goal
Verify the complete `docket` v1.0 deliverable end-to-end: clean TypeScript compilation, `tsdown` single-file ESM bundle, npm package tarball contents, and CLI smoke execution against a local git repository fixture.

## Files to Create / Modify
- `tests/e2e/cli-e2e.test.ts`

## Implementation Requirements
1. Build the production CLI bundle (`npm run build`) and verify `dist/cli.js` has the `#!/usr/bin/env node` shebang and executes cleanly.
2. Run `npm pack --dry-run --json` and assert that only `dist/` and `templates/` (plus `package.json`/metadata) are included — no `src/`, `tests/`, `backlog/`, or `.docket/` artifacts.
3. Execute `node dist/cli.js init` in a temporary Node repo fixture and `node dist/cli.js verify --base HEAD` (or branch diff) to confirm the bundled CLI works identically to source.
4. Run the full test suite (`npm test`) and `npm run typecheck` with zero warnings or skipped assertions.

## Acceptance Criteria
- `npm run typecheck` exits `0`.
- `npm run build` exits `0`.
- `npm test` exits `0` with all unit, workflow, CLI, and E2E tests passing.
- `npm pack --dry-run` confirms clean package contents (`dist/` and `templates/`).

## Verification Steps
```bash
npm run typecheck
npm run build
npm test
npm pack --dry-run
```
