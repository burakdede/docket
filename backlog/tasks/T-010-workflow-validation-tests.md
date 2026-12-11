# T-010: Add Workflow Validation & Governance Logic Tests

- **Status:** `done`
- **Phase:** Phase 2: GitHub Actions Governance Pipeline (Epic 2)
- **Depends On:** `T-007`, `T-008`, `T-009`
- **Unblocks:** `T-016`
- **Spec References:**
  - `docket_v1_0_technical_architecture_implementation_specification.md` §7.1–7.3 (lines 1310–1765)
  - §8 (Stories 2.1 & 2.2 acceptance criteria, lines 1784–1789)

## Goal
Create automated tests verifying that all three GitHub Actions workflow templates parse cleanly and preserve every security invariant (permissions, `persist-credentials: false`, bot ID `41898282`, SHA pinning, manifest guard, closing-keyword regexes).

## Files to Create / Modify
- `tests/templates/workflows.test.ts`

## Implementation Requirements
1. Parse `templates/docket-lease.yml`, `templates/docket-verify.yml`, and `templates/docket-label.yml` using `yaml`.
2. Assert structural and security invariants:
   - `docket-lease.yml`: concurrency group with `cancel-in-progress: false`, `persist-credentials: false`, `BOT_ID = 41898282`, handles `issue_comment` and unmerged `pull_request: [closed]`.
   - `docket-verify.yml`: `permissions.contents === "read"`, `persist-credentials: false`, `node-version: "24"`, protected manifest list, `git show ${baseRef}:.specify/gates.yml`, `test-receipt.json` upload.
   - `docket-label.yml`: `workflow_run` on `["docket-verify"]`, `BOT_ID = 41898282`, `pr.head.sha` pinning against both `receipt.head_sha` and `workflowHeadSha`, `pulls.listFiles`, cross-repo closing keyword rejection, single-issue atomicity check, and `ready-to-merge` labeling.
3. Test the closing-keyword regexes extracted from `docket-label.yml` against single-issue, multi-issue, and cross-repo (`owner/repo#12`) PR bodies.

## Acceptance Criteria
- All assertions in `tests/templates/workflows.test.ts` pass under `npm test`.
- Any accidental regression to security-critical workflow settings fails the test suite.

## Verification Steps
```bash
npm test -- tests/templates/workflows.test.ts
```
