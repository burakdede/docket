# Preserve the original checkout when resuming a PR

## Status

Accepted

## Context

Submission publishes a verified snapshot without moving the contributor’s HEAD or staging files. The original workspace can still look dirty after a successful push.

## Decision

Resume the author’s primary PR in a separate worktree at the exact GitHub commit. Reuse that worktree only while clean and at the expected commit. On first use, accept pending files in the original checkout only when they match the verified snapshot published to that PR.

## Consequences

The original index stays intact. A mismatch requires manual reconciliation. Contributors push reviewed changes to the existing fork branch. Docket cannot open another draft from the review workspace.
