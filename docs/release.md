# Preview verification

The [sandbox](https://github.com/burakdede/docket-demo) exercised one GitHub account. The separate-account drill below remains open. Use the preview on a low-risk issue with human review. Keep existing CI and merge rules. The [pilot](./pilot.md) follows the preview.

Build from a clean checkout with Node.js 24. Follow the [development checks](../CONTRIBUTING.md) and rebuild the Action. Fail the release if the bundle differs from the committed files.

1. Inspect the tarball manifest. Install the tarball in a fresh directory. Confirm the package name, repository URL, executable and version before using registry instructions.
2. Run `docket init` in a public sandbox. Check that both Action references resolve to the same reviewed commit. Keep the signal unprivileged and review every permission change.
3. Verify [rollback](./rollback.md). Complete the [two-account drill](#two-account-drill) before claiming verified fork support.
4. Confirm scope ownership, registry availability and a matching version tag. Release CI verifies the package without publishing it.

## v0.2.0 candidate scope

Ship the contributor and reviewer workflow without the optional regression comparison. The two-reporter and isolation checks in [#61](https://github.com/burakdede/docket/issues/61) have no complete candidate evidence. Keep the existing local gates. No additional recipes, test replays, parser dependencies or comparison flags are part of this candidate. The existing `preview` command still samples GitHub PRs.

Before updating the installer, take the full commit ID of the merged, reviewed Action. Verify that both installed writer steps use that commit. Check the skill revision separately. If the bundle or its inputs change, repeat this gate and refresh both writer references.

On Node 24, run the following from the clean candidate on macOS and Linux.

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
npm run test:coverage
npm run build:action
git diff --exit-code -- action
npm pack --dry-run
```

Require at least 95% lines and functions. Compare the workflow files against v0.0.1. The signal has no permissions and performs no checkout. Only reconciliation has issue and pull request write permissions. The writer reads GitHub data and runs the pinned Action. Never run PR code, comment text or downloaded artifacts in that job. Confirm label changes refresh the invitation without a status-label loop.

## Two-account drill

A maintainer opens one invitation. A different account forks the repository, requests ownership and opens a draft with a closing link. Check that the CLI and issue agree before editing.

For a restricted issue confirm assisted inspection stops and manual work can proceed. Expect the draft in the author queue. Mark it ready while CI runs. Let the PR signal finish first. Confirm checking changes to review on CI completion alone. Save both run links and the head SHA.

Request changes, confirm the author queue and push a revision from the same fork branch. Request another review and verify the handoff. Verify the same review card follows the head, ignores a late check on the old commit and keeps contributor observations separate from CI. Test manual linking, reassignment, a missed update, withdrawal and removal. Merge and confirm both cards reconcile. Retain sanitized event examples, run links and screenshots with permission. Keep tokens and private payloads out of fixtures.

## Client compatibility

### v0.2.0 verification

The [current Action](https://github.com/burakdede/docket/commit/a64da250fb0575347f7d3c7713d6ef61499cab10) excludes generated summaries from evidence. See [the release checklist](https://github.com/burakdede/docket/issues/67) for the latest package checks.

Earlier tests covered [the packaged candidate](https://github.com/burakdede/docket/commit/9636812405d58178321cbcce2071e55fbd1c6c2b) on Node 24. The [Action](https://github.com/burakdede/docket/commit/1e837bf603bdd206a9362781601c589adda4a34f) and [skills](https://github.com/burakdede/docket/commit/fce54f0876a0392e580eae51ebbf050b28493a60) have separate pins. [Linux and macOS checks](https://github.com/burakdede/docket/actions/runs/49815693081) cover type checking, bundle identity, full tests with coverage and packing.

| Check | Result and boundary |
| --- | --- |
| Clean npm installation | Verified the executable, manifest, both workflows, repeat installation, inspection, local verification and private JSON draft preview. [Package evidence and SHA-256](https://github.com/burakdede/docket/issues/66) |
| Upgrade and rollback | [Disposable installs and read-only sandbox replay](https://github.com/burakdede/docket/issues/64) preserved the owner, primary PR and card identities. |
| Codex CLI 0.178.0 | Both installed role instructions produced the parser-tested invitation, respected manual-only work and selected the existing assisted session. |
| Claude Code 2.1.348 with Haiku | Both roles passed the same cases. The earlier skill incorrectly discouraged a manual invitation. [Correction and retest](https://github.com/burakdede/docket/pull/82) |
| Separate accounts | [Pending a second participant](https://github.com/burakdede/docket/issues/65). Keep tagging and publication on hold. |

The live clients received the installed skill text and synthetic decisions in disposable projects. Both left publication to the author and distinguished old CI from current evidence. These trials did not exercise automatic skill discovery or live GitHub writes. Automated fork tests use real local Git worktrees and simulated clients.

### Previous client compatibility

| Client | Evidence for 0.0.1 |
| --- | --- |
| Codex CLI 0.177.4 | One isolated edit returned a valid structured answer. The independent regression failed before the edit and passed afterward. |
| Claude Code 2.1.347 | A restricted Haiku run with Read and Edit fixed the same arithmetic fixture and returned a valid report. The independent test failed before and passed after. |

Both clients use the same report fields. Claude Code requires a compatible JSON Schema dialect, so Docket sends Draft 7. The Claude fixture allowed edits in a disposable directory. Docket leaves permission choices to the client.

We verified installation of both skills for each client. Automated `grab` and `resume` tests use simulated client processes with real Git worktrees. The live tests covered isolated edits.

Use the [manual path](./contributors.md) when a client cannot finish. A successful process or a model report alone cannot verify a patch.
