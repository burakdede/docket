# Separate PR signals from repository writes

## Status

Accepted

## Context

GitHub blocked the privileged PR trigger in the public sandbox. Fork events can omit the list of linked pull requests.

## Decision

A workflow with no token permissions signals PR and review activity. Its completion wakes the pinned default-branch Action. Resolve missing PR numbers by head SHA and base repository. Read current links, ownership, files and checks directly from GitHub inside the issue queue. Never consume a signal artifact or execute PR code.

## Consequences

Each signal needs another runner. Workflow approval delays and merge conflicts can delay updates. Scheduled and manual runs refresh managed issues independently.

Posting the review card returned HTTP 403 with issue write access alone. Only reconciliation receives pull request write access. This token can also edit PRs, so review the pinned code when updating it.
