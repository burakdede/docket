# Remove Docket without dropping work

1. Stop opening invitations. Comment `/docket pause` on each active issue to prevent new starts.
2. Run `docket list owner/repo --json > active.json` outside the checkout. Compare the export with open issues and PRs. Keep it private. If reads fail, wait for GitHub to recover.
3. Confirm each holder and primary PR with the contributor. Assign the human owner in GitHub and record the agreed brief and evidence on the issue.
4. Comment `/docket withdraw` on each issue. Wait for the run to finish. Confirm the status labels are gone, review comments are retired and assignments remain intact. Remove any remaining repository labels only after confirming Docket owns them.
5. Remove both generated workflow files in one PR. Remove optional configuration only if no other process uses it. Keep ordinary CI and branch protection in place.

After an unexpected removal, the last card may be stale. Use GitHub assignments and review history to confirm ownership. Restore the same reviewed workflows and run Docket manually to reconcile before continuing. Never discard local branches during a handoff.
