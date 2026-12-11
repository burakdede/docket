# T-011: Implement Bot-Verified GitHub Lease Client

- **Status:** `done`
- **Phase:** Phase 3: Local Workspace & Agent Runner (Epic 3 / Story 3.1)
- **Depends On:** `T-002`
- **Unblocks:** `T-015`
- **Spec References:**
  - `docket_v1_0_technical_architecture_implementation_specification.md` §3 (Invariant 1: Immutable Bot Identity, line 76)
  - §4.2 (Sticky Issue State Contract, lines 136–149)
  - §6.4 (`src/github/lease.ts`, lines 542–692)
  - §8 (Story 3.1, lines 1792–1794)

## Goal
Implement the GitHub issue URL parser, bot-verified sticky lease reader, fast-fail pre-checker, `/claim` poller, and `/release` commenter using `gh` via `execFileSync`.

## Files to Create / Modify
- `src/github/lease.ts`
- `tests/github/lease.test.ts`

## Implementation Requirements
1. Define `GITHUB_ACTIONS_BOT_ID = 41898282` and `MARKER = "<!-- docket:state "`.
2. Export `LeaseStateSchema` (Zod v4) and `LeaseState` type matching Spec §6.4.
3. Implement `parseIssueUrl(url: string)` supporting `http(s)://github.com/<owner>/<repo>/issues/<num>` (ignoring trailing query/hash), throwing a descriptive error on invalid URLs.
4. Implement `getAuthenticatedUser()` and `getDefaultBranch(owner, repo)` via `execFileSync("gh", ...)`.
5. Implement `fetchIssueAndLease(owner, repo, issueNumber)`:
   - Fetch issue metadata and paginated comments (`gh api --paginate`).
   - Parse sticky state **only** from comments where `comment?.user?.id === 41898282` and `comment.body.includes(MARKER)`. Ignore any human-authored spoofed comments.
6. Implement `acquireLease(owner, repo, issueNumber, actor)`:
   - Fast-fail if `agent-ready` label is missing, if `status === "pr_submitted"`, or if an unexpired lease is held by another user.
   - Return immediately if an unexpired lease is already held by `actor`.
   - Otherwise post `/claim` via `gh issue comment` and poll with stepped backoff (`2000ms` -> `+1000ms` -> cap `5000ms`) up to `45_000ms` deadline.
   - Throw immediately if another actor wins the lease race; throw timeout error after 45s.
7. Implement `postReleaseComment(owner, repo, issueNumber)` posting `/release` via `gh issue comment`.

## Acceptance Criteria
- Spoofed human comments (`user.id !== 41898282`) containing `<!-- docket:state ... -->` are completely ignored.
- Actively leased issues (held by another user) abort in pre-check without posting `/claim`.
- Expired leases (`expires_at <= now`) proceed to post `/claim`.
- `parseIssueUrl` handles standard URLs, query/hash suffixes, and rejects non-issue URLs.

## Verification Steps
```bash
npm run typecheck
npm test -- tests/github/lease.test.ts
```
