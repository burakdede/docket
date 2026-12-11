# T-007: Implement Atomic Issue Lease Workflow Template (`docket-lease.yml`)

- **Status:** `todo`
- **Phase:** Phase 2: GitHub Actions Governance Pipeline (Epic 2 / Story 2.1)
- **Depends On:** `T-006`
- **Unblocks:** `T-009`, `T-010`
- **Spec References:**
  - `docket_v1_0_technical_architecture_implementation_specification.md` §3 (Invariant 1: Immutable Bot Identity, line 76)
  - §4.2 (Sticky Issue State Contract, lines 136–149)
  - §7.1 (`.github/workflows/docket-lease.yml`, lines 1312–1492)
  - §8 (Story 2.1, lines 1784–1786)

## Goal
Author `templates/docket-lease.yml` implementing the concurrency-serialized atomic issue lease state machine on GitHub Issues.

## Files to Create / Modify
- `templates/docket-lease.yml`

## Implementation Requirements
1. **Triggers & Concurrency:**
   - `issue_comment: types: [created]` (non-PR comments starting with `/claim` or `/release`).
   - `pull_request: types: [closed]` (only when `merged == false`).
   - `concurrency.group`: `docket-lease-${{ github.event.issue.number || github.event.pull_request.number }}`, `cancel-in-progress: false`.
   - `permissions`: `issues: write`, `contents: read`.
2. **Checkout & Config:**
   - `actions/checkout@v4` with `sparse-checkout: .specify/gates.yml`, `persist-credentials: false`.
   - Read `lease.duration_minutes` from `.specify/gates.yml` (default `120`).
3. **Immutable Bot Identity & Sticky State:**
   - Filter sticky comments strictly by `c.user.id === 41898282` (`github-actions[bot]`) and `<!-- docket:state `.
   - Support upsert (`updateComment` if existing, `createComment` otherwise).
4. **State Transitions:**
   - **Unmerged `pull_request: closed`:** Parse single closing issue ref (`Closes|Fixes|Resolves #<num>`), verify `sticky.state.holder === pr.user.login`, remove `leased` label, and transition sticky state to `available`.
   - **`/claim`:** Require `agent-ready` label, ignore if `pr_submitted`, if active unexpired lease exists reply with `@<actor> Issue is leased to @<holder> until ...` (unless already held by `actor`), otherwise reclaim expired or unclaimed issue, add `leased` label, and set `status: "leased"` with `claimed_at` and `expires_at`.
   - **`/release`:** Only if `sticky.state.holder === actor`; remove `leased` label and transition sticky state to `available`.

## Acceptance Criteria
- Valid YAML workflow matching Spec §7.1.
- Enforces `BOT_ID = 41898282` and `cancel-in-progress: false` concurrency serialization.
- Handles `/claim`, `/release`, lazy expiration reclamation, and unmerged PR lease release.

## Verification Steps
```bash
node -e 'import("yaml").then(async y => { const fs = await import("node:fs"); y.parse(fs.readFileSync("templates/docket-lease.yml", "utf8")); console.log("Valid YAML"); })'
```
