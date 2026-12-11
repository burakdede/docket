# T-008: Implement Fork-Safe Verification Workflow Template (`docket-verify.yml`)

- **Status:** `done`
- **Phase:** Phase 2: GitHub Actions Governance Pipeline (Epic 2 / Story 2.2)
- **Depends On:** `T-006`
- **Unblocks:** `T-009`, `T-010`
- **Spec References:**
  - `docket_v1_0_technical_architecture_implementation_specification.md` §3 (Invariants 2, 3, 4, 8, lines 77–83)
  - §7.2 (`.github/workflows/docket-verify.yml`, lines 1494–1572)
  - §8 (Story 2.2, lines 1787–1789)

## Goal
Author `templates/docket-verify.yml` to run untrusted fork PR tests in an isolated read-only job, guard manifests/workflows before install, execute base-branch `.specify/gates.yml` commands, and upload a SHA- and PR-bound `test-receipt.json` artifact.

## Files to Create / Modify
- `templates/docket-verify.yml`

## Implementation Requirements
1. **Triggers & Permissions:**
   - `pull_request: types: [opened, synchronize, reopened]`.
   - `permissions`: `contents: read` only.
2. **Checkout & Runtime:**
   - `actions/checkout@v4` with `fetch-depth: 0` and `persist-credentials: false`.
   - `actions/setup-node@v4` with `node-version: "24"`.
3. **Manifest Guard & Base-Branch Execution:**
   - Inspect `git diff --name-only origin/${{ github.base_ref }}...HEAD`.
   - Immediately fail (`exit 1`) if any modified file is in protected manifests (`package.json`, `package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`, `pyproject.toml`, `Cargo.toml`, `go.mod`) or starts with `.github/` or `.specify/`.
   - Read `.specify/gates.yml` strictly from `origin/${{ github.base_ref }}` via `git show`.
   - Run `install_command` (default `npm ci --ignore-scripts`) and each `verification.commands` entry with `CI: "true"`.
4. **Receipt Artifact:**
   - On `success()`, write `test-receipt.json` containing `tests_passed: true`, `pr_number`, `head_sha`, `base_ref`.
   - Upload `docket-test-receipt` via `actions/upload-artifact@v4` with `retention-days: 1`.

## Acceptance Criteria
- Valid YAML workflow matching Spec §7.2.
- `persist-credentials: false` and `contents: read` are enforced.
- Protected manifest/workflow edits are rejected before `install_command` runs.
- `test-receipt.json` binds `pr_number` and `head_sha` for `docket-label.yml`.

## Verification Steps
```bash
node -e 'import("yaml").then(async y => { const fs = await import("node:fs"); y.parse(fs.readFileSync("templates/docket-verify.yml", "utf8")); console.log("Valid YAML"); })'
```
