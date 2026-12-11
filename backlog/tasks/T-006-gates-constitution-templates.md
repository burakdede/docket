# T-006: Create Canonical `gates.yml` & Constitution Templates

- **Status:** `done`
- **Phase:** Phase 2: GitHub Actions Governance Pipeline (Epic 2)
- **Depends On:** `T-003`
- **Unblocks:** `T-007`, `T-008`, `T-014`
- **Spec References:**
  - `docket_v1_0_technical_architecture_implementation_specification.md` §4.1 (`.specify/gates.yml` v1 Canonical Schema, lines 90–134)
  - §5 (Repository Layout `templates/`, lines 170–175)
  - §6.7 (`init` command constitution text, lines 1131–1135)

## Goal
Create the canonical `templates/gates.yml` and `templates/constitution.md` files distributed in the `docket` npm package.

## Files to Create / Modify
- `templates/gates.yml`
- `templates/constitution.md`

## Implementation Requirements
1. **`templates/gates.yml`**:
   - Match the canonical v1 schema from Spec §4.1 (`version: 1`, `lease`, `disclosure`, `setup`, `verification`, `constraints`).
   - Validate cleanly against `GateConfigSchema` from `src/gate/schema.ts`.
2. **`templates/constitution.md`**:
   - Match the default constitution template from Spec §6.7:
     - Keep diffs focused strictly on the issue specification.
     - Add unit tests covering normal behavior and edge cases.
     - Do not modify dependency manifests or CI workflows.

## Acceptance Criteria
- `templates/gates.yml` parses and passes `GateConfigSchema.parse(...)` without errors or missing fields.
- `templates/constitution.md` exists and is non-empty.

## Verification Steps
```bash
node -e 'import("./src/gate/schema.ts").then(async m => { const fs = await import("node:fs"); const y = await import("yaml"); m.GateConfigSchema.parse(y.parse(fs.readFileSync("templates/gates.yml", "utf8"))); console.log("OK"); })'
```
