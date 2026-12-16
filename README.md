# Docket

**Know who’s fixing an issue and what the reviewer needs to see.**

Docket is a GitHub Action for public repositories. A maintainer invites help and asks for a specific result. Docket shows the owner and linked PR on the issue, then puts the request beside the contributor’s report and configured CI checks on the PR.

![A maintainer asks for a file count and an unchanged Git index. The owner finds PR #3. The reviewer checks whether staged changes survived.](./docs/github-workflow.gif)

[Read the walkthrough](./docs/maintainers.md#one-fix-from-issue-to-review) · [See the issue](https://github.com/burakdede/docket-demo/issues/1#issuecomment-7714301867) · [Inspect the test](https://github.com/burakdede/docket-demo/pull/3/files)

## For maintainers

[Install two workflows](./docs/maintainers.md#install). Post a new comment on an existing issue, then assign one contributor in GitHub.

```text
/docket open
Evidence: Count 0 → 2, index unchanged.
```

For self-service claims, use `/docket open self`. Review PRs labeled [`docket:review`](./docs/maintainers.md#review-queue). Your CI and merge rules stay in place.

## For contributors

On a `docket:available` issue, comment `/docket claim` and wait for confirmation. If someone owns it, coordinate on the issue or linked PR. When you [submit a fix](./docs/contributors.md#show-what-changed), use `Fixes #42` with the actual issue number and describe the result under `## Evidence`.

## Try the CLI on a live issue

GitHub alone is enough. With the [optional CLI](./docs/maintainers.md#install), this read-only check shows your next step.

```sh
docket inspect burakdede/docket-demo#1
```

[Watch the CLI](./docs/commands.md#docket-inspect-and-docket-list) · [Use Codex or Claude Code](./docs/agents.md) · [Review permissions](./docs/maintainers.md#enable-docket-in-your-project) · [Contribute to Docket](./CONTRIBUTING.md)

**v0.2.0 candidate** · [Upgrade from 0.0.1](./docs/maintainers.md#upgrade-from-001) · [Verification status](./docs/release.md) · [Rollback](./docs/rollback.md)
