# Keep coordination in each GitHub repository

## Status

Accepted for v0.0.1

## Context

Docket must be fully functional even if its creator shuts down every server they own. Adoption by one project must never create a hosting obligation for another.

## Decision

Distribute a versioned GitHub Action and an optional CLI. Both use the same TypeScript policy engine. Each repository pins the Action by full commit SHA. Update the pin through a reviewed dependency PR.

Use GitHub assignees, closing links, reviews and checks as current facts. Validate invitation commands against their authors and permissions. One maintained comment carries a revision hash and recoverable metadata. A bot identity or marker alone cannot prove authorization.

Resolve every affected issue before writing. Serialize mutations by issue, including PR events. Queue claims across the repository to check contributor limits. Refresh facts after acquiring the slot and confirm writes. Reconcile again on subsequent events and scheduled runs.

The Action uses the repository token. Never check out or execute PR code in a write job. The CLI uses the contributor’s GitHub CLI credentials for GitHub only. Workspaces and caches stay local.

## Consequences

The repository controls its runner usage, workflow permissions and updates. Removing the workflow stops automation. Existing assignments, branches and CI continue to work.

[GitHub concurrency](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency) allows 100 pending entries with `queue: max`. Overflow can cancel work and dispatch order can differ from queue order. Manual edits and other bots can race with Docket. Recheck before acting and stop on conflicting or stale data.
