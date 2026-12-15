# Preview verification

The [sandbox](https://github.com/burakdede/docket-demo) exercised one GitHub account. The separate-account drill below remains open. Use the preview on a low-risk issue with human review. Keep existing CI and merge rules. The [pilot](./pilot.md) follows the preview.

Build from a clean checkout with Node.js 24. Follow the [development checks](../CONTRIBUTING.md) and rebuild the Action. Fail the release if the bundle differs from the committed files.

1. Inspect the tarball manifest. Install the tarball in a fresh directory. Confirm the package name, repository URL, executable and version before using registry instructions.
2. Run `docket init` in a public sandbox. Check that both Action references resolve to the same reviewed commit. Keep the signal unprivileged and review every permission change.
3. Verify [rollback](./rollback.md). Complete the [two-account drill](#two-account-drill) before claiming verified fork support.
4. Confirm scope ownership, registry availability and a matching version tag. Release CI verifies the package without publishing it.

## Two-account drill

A maintainer opens one invitation. A different account forks the repository, requests ownership and opens a draft with a closing link. Check that the CLI and issue agree before editing.

Request changes and push a revision. Verify the same review card follows the head, ignores a late check on the old commit and keeps contributor observations separate from CI. Test manual linking, reassignment, a missed update, withdrawal and removal. Retain sanitized event examples and run links. Keep tokens and private payloads out of fixtures.

## Client compatibility

| Client | Evidence for 0.0.1 |
| --- | --- |
| Codex CLI 0.177.4 | One isolated edit returned a valid structured answer. The independent regression failed before the edit and passed afterward. |
| Claude Code 2.1.347 | A restricted Haiku run with Read and Edit fixed the same arithmetic fixture and returned a valid report. The independent test failed before and passed after. |

Both clients use the same report fields. Claude Code requires a compatible JSON Schema dialect, so Docket sends Draft 7. The Claude fixture allowed edits in a disposable directory. Docket leaves permission choices to the client.

We verified installation of both skills for each client. Automated `grab` and `resume` tests use simulated client processes with real Git worktrees. The live tests covered isolated edits.

Use the [manual path](./contributors.md) when a client cannot finish. A successful process or a model report alone cannot verify a patch.
