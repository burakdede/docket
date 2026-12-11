# T-003: Implement Gate Config Zod Schema & Base-Ref Loader

- **Status:** `done`
- **Phase:** Phase 1: Deterministic Gate Engine (Epic 1 / Story 1.1)
- **Depends On:** `T-002`
- **Unblocks:** `T-004`, `T-006`, `T-013`
- **Spec References:**
  - `docket_v1_0_technical_architecture_implementation_specification.md` §3 (Invariant 2: Base-Branch Policy Authority, line 77)
  - §4.1 (`.specify/gates.yml` v1 Canonical Schema, lines 90–134)
  - §6.1 (`src/gate/schema.ts`, lines 240–305)
  - §8 (Story 1.1, lines 1772–1775)

## Goal
Implement `GateConfigSchema` with Zod v4 and `loadGateConfig` supporting both local disk loading and trusted `git show <ref>:.specify/gates.yml` loading.

## Files to Create / Modify
- `src/gate/schema.ts`
- `tests/gate/schema.test.ts`

## Implementation Requirements
1. Define and export `GateConfigSchema` and `GateConfig` type in `src/gate/schema.ts` matching Spec §6.1:
   - `version`: `z.literal(1)`
   - `lease`:
     - `duration_minutes`: `int`, `min(15)`, `max(480)`, default `120`
     - `enforce_on_labeled_issues`: `boolean`, default `true`
     - `auto_close_unleased_prs`: `boolean`, default `false`
   - `disclosure`:
     - `append_trailer`: `boolean`, default `true`
   - `setup`:
     - `install_command`: `string.min(1)`, default `"npm ci --ignore-scripts"`
   - `verification`:
     - `commands`: `string.min(1)[]`, default `[]`
     - `require_tests_modified`: `boolean`, default `true`
     - `test_patterns`: `string.min(1)[]`, default `["**/*.test.*", "**/*.spec.*", "tests/**", "__tests__/**"]`
   - `constraints`:
     - `max_files_changed`: `int`, `min(1)`, `max(100)`, default `8`
     - `max_lines_added`: `int`, `min(1)`, `max(5000)`, default `300`
     - `max_bytes_added`: `int`, `min(256)`, `max(1_048_576)`, default `32768`
     - `allow_binary_files`: `boolean`, default `false`
     - `allow_symlinks`: `boolean`, default `false`
     - `allow_submodules`: `boolean`, default `false`
     - `allowed_paths`: `string.min(1)[]`, `min(1)` (required)
     - `forbidden_paths`: `string.min(1)[]`, default `[".github/**", ".specify/**"]`
2. Implement `loadGateConfig(options: { fromGitRef?: string; cwd?: string } = {}): GateConfig`:
   - When `fromGitRef` is provided, execute `execFileSync("git", ["show", `${options.fromGitRef}:.specify/gates.yml`], { cwd: options.cwd, encoding: "utf8" })` (never shell interpolation).
   - Otherwise read `join(options.cwd ?? process.cwd(), ".specify/gates.yml")`.
   - Parse with `yaml` (`parseYaml`) and validate with `GateConfigSchema.parse(...)`.

## Acceptance Criteria
- Default hydration populates all optional `lease`, `disclosure`, `setup`, `verification`, and `constraints` defaults when given minimal valid YAML (`version: 1` + `verification` + `constraints.allowed_paths`).
- Out-of-range values (`duration_minutes < 15` or `> 480`, `max_files_changed > 100`, `max_bytes_added < 256`, empty `allowed_paths`, `version !== 1`) throw descriptive Zod validation errors.
- Invalid YAML syntax surfaces `yaml` parse errors with line/column context.
- `loadGateConfig({ fromGitRef })` reads `.specify/gates.yml` from the specified git ref even when the working tree has modified or deleted `.specify/gates.yml`.

## Verification Steps
```bash
npm run typecheck
npm test -- tests/gate/schema.test.ts
```
