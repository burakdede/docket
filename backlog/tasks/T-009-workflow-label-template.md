# T-009: Implement Trusted Governance & Drive-By Enforcer Template (`docket-label.yml`)

- **Status:** `done`
- **Phase:** Phase 2: GitHub Actions Governance Pipeline (Epic 2 / Story 2.2)
- **Depends On:** `T-007`, `T-008`
- **Unblocks:** `T-010`
- **Spec References:**
  - `docket_v1_0_technical_architecture_implementation_specification.md` §3 (Invariants 1–7, lines 76–82)
  - §7.3 (`.github/workflows/docket-label.yml`, lines 1574–1765)
  - §8 (Story 2.2, lines 1787–1789)

## Goal
Author `templates/docket-label.yml` running on the trusted default branch via `workflow_run` to enforce SHA pinning, authoritative PR diff caps, single-issue atomicity, bot-verified lease ownership, optional drive-by PR closure, and `ready-to-merge` labeling.

## Files to Create / Modify
- `templates/docket-label.yml`

## Implementation Requirements
1. **Trigger & Permissions:**
   - `workflow_run: workflows: ["docket-verify"], types: [completed]`.
   - Job `if`: `github.event.workflow_run.event == 'pull_request' && github.event.workflow_run.conclusion == 'success'`.
   - `permissions`: `pull-requests: write`, `issues: write`, `contents: read`, `actions: read`.
2. **Receipt Download & SHA Pinning:**
   - Download `docket-test-receipt` using `run-id: ${{ github.event.workflow_run.id }}`.
   - Resolve `prNumber` from `workflow_run.pull_requests[0]?.number || receipt.pr_number` (handles fork PRs where `pull_requests` is `[]`).
   - Fetch live PR via `github.rest.pulls.get` and verify `pr.head.sha === receipt.head_sha && pr.head.sha === workflow_run.head_sha`.
3. **Base-Branch Policy & Authoritative Diff Enforcement:**
   - Fetch `.specify/gates.yml` from `pr.base.ref` via `repos.getContent`.
   - Paginate `pulls.listFiles` and enforce `max_files_changed`, `max_lines_added`, `max_bytes_added` (from added patch lines), `.github/` & `.specify/` protection, and `require_tests_modified`.
4. **Single-Issue Atomicity & Lease Ownership:**
   - Reject cross-repo closing keywords (`owner/repo#N`).
   - Require exactly 1 `Closes|Fixes|Resolves #<num>` reference.
   - Verify target issue has `agent-ready` label and bot-authored (`user.id === 41898282`) sticky state has an unexpired `leased` status held by `pr.user.login`.
5. **Enforcement Actions:**
   - On any violation: post violation summary comment on PR; if `unleasedDriveBy && autoCloseUnleased`, close PR automatically.
   - On pass: add `ready-to-merge` label to PR and update issue sticky comment to `status: 'pr_submitted'` with `pr_number`.

## Acceptance Criteria
- Valid YAML workflow matching Spec §7.3.
- Enforces SHA pinning, fork PR resolution via receipt `pr_number`, single-issue atomicity, and bot-ID `41898282` lease verification.
- Supports both flagging and auto-closing unleased drive-by PRs per `auto_close_unleased_prs`.

## Verification Steps
```bash
node -e 'import("yaml").then(async y => { const fs = await import("node:fs"); y.parse(fs.readFileSync("templates/docket-label.yml", "utf8")); console.log("Valid YAML"); })'
```
