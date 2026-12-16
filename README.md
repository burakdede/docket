# Docket

**Get the contributions you asked for, with the evidence you need to review them.**

Docket is a GitHub Action for public repositories. Invite fixes and set rules for contributors and coding agents before work begins.

- **Avoid duplicate work.** Show who owns the issue and link the existing PR.
- **Set [contribution rules](./docs/invitations.md#contribution-rules-for-v020).** Reserve beginner issues for manual work, request AI disclosure and guide contributors through self-review.
- **Know when to review.** See the request, the author’s observations and configured CI results side by side. The [queue](./docs/maintainers.md#review-queue) shows who acts next.

No hosted service, database, AI subscription or contributor CLI required.

[Demo PR](https://github.com/burakdede/docket-demo/pull/3) · [Install](./docs/maintainers.md#install) · [Contributor guide](./docs/contributors.md)

![A maintainer asks for a file count and an unchanged Git index. The owner finds PR #3. The reviewer checks whether staged changes survived.](./docs/github-workflow.gif)

[Read the walkthrough](./docs/maintainers.md#one-fix-from-issue-to-review) · [See the issue](https://github.com/burakdede/docket-demo/issues/1#issuecomment-7714301867) · [Inspect the test](https://github.com/burakdede/docket-demo/pull/3/files)

## For maintainers

After installing both workflows, comment on an issue and assign one contributor.

```text
/docket open
Evidence: Count 0 → 2, index unchanged.
```

For self-service claims, use `/docket open self`. Your CI and merge rules stay in place. [Try one issue](./docs/pilot.md#phase-a-usability).

## For contributors

On a `docket:available` issue, comment `/docket claim` and wait for confirmation. If someone owns it, coordinate on the issue or linked PR. When you [submit a fix](./docs/contributors.md#show-what-changed), use `Fixes #42` with the actual issue number and describe the result under `## Evidence`.

## Try the CLI on a live issue

This read-only [CLI](./docs/maintainers.md#install) command shows your next step.

```sh
docket inspect burakdede/docket-demo#1
```

[Watch the CLI](./docs/commands.md#docket-inspect-and-docket-list) · [Use Codex or Claude Code](./docs/agents.md) · [Review permissions](./docs/maintainers.md#enable-docket-in-your-project) · [Contribute to Docket](./CONTRIBUTING.md)

**v0.2.0 candidate** · [Upgrade from 0.0.1](./docs/maintainers.md#upgrade-from-001) · [Verification status](./docs/release.md) · [Rollback](./docs/rollback.md)
