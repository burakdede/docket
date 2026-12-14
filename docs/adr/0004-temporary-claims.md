# Keep temporary claims separate from assignments

## Status

Accepted

## Context

A maintainer or another bot can assign the same person while a claim is expiring. Removing that assignment would discard someone else's decision.

## Decision

Store the winning comment ID on the current issue card. Replay the maintainer's self-service invitation and the matching unedited human command. Derive time limits from the request and policy. Respect live assignees and linked PRs. Serialize claim requests across the repository and check active grants before choosing a winner.

## Consequences

The card shows temporary ownership. GitHub's assignee filter shows native assignments only. A deleted claim cannot prove ownership. The workflow never needs to remove an assignee. Reconciliation can recover from dropped events only while the underlying GitHub records remain available.
