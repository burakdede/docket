# T-002: Verify Build & Test Toolchain Baseline

- **Status:** `todo`
- **Phase:** Phase 0: Foundation
- **Depends On:** `T-001`
- **Unblocks:** `T-003`, `T-011`
- **Spec References:**
  - `docket_v1_0_technical_architecture_implementation_specification.md` §2 (Build Toolchain, lines 23–27)
  - §5.1 (`package.json` scripts, lines 193–197)

## Goal
Establish a working TypeScript + `tsdown` + `node --test` baseline so every subsequent module can be typechecked, bundled, and unit-tested cleanly.

## Files to Create / Modify
- `src/cli.ts` (minimal placeholder entrypoint with `#!/usr/bin/env node` and `--version` output)
- `tests/smoke.test.ts` (minimal `node:test` baseline check)

## Implementation Requirements
1. Create a minimal `src/cli.ts` using `commander` (`name("docket")`, `version("1.0.0")`) so `tsdown` and `tsc` have a valid entrypoint.
2. Ensure `node --test` discovers `.ts` test files cleanly on Node 24+ (using native TypeScript type-stripping or compiling/importing appropriately — verify `npm test` runs without extra test runner dependencies).
3. Verify `tsdown` produces `dist/cli.js` and `dist/cli.d.ts` cleanly.

## Acceptance Criteria
- `npm run typecheck` exits `0`.
- `npm run build` exits `0` and produces `dist/cli.js`.
- `node dist/cli.js --version` prints `1.0.0` and exits `0`.
- `npm test` exits `0` and executes `tests/smoke.test.ts`.

## Verification Steps
```bash
npm run typecheck
npm run build
node dist/cli.js --version
npm test
```
