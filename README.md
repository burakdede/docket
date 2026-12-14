# Docket

**Help contributors start the right fix and bring the evidence you need to review it.**

If you often redirect duplicate PRs or ask authors how they tested a fix, start with one GitHub issue. Docket shows who owns the work, what to leave alone, and who should act next. Contributors and coding agents can follow the same instructions.

[Live issue](https://github.com/burakdede/docket-demo/issues/1) · [Review card](https://github.com/burakdede/docket-demo/pull/3#issuecomment-7714672357) · [Install the preview](./docs/maintainers.md#install) · [CLI reference](./docs/commands.md)

Each public repository runs its own [GitHub Action](./docs/adr/0002-github-native.md). Keep your existing CI, templates, and merge rules. You need no server, database, or Docket account.

## Start with one issue

**1. Invite a fix.** After [installing the workflows](./docs/maintainers.md#install), post a new comment on an issue you’re ready to review.

```text
/docket open
Goal: Count edited, partially staged, and new files.
Exclude: Changing the Git index.
Evidence: Show the count before and after. Compare the index.
```

**2. Choose one contributor.** Assign them in GitHub. The issue card shows the owner and the agreed scope. Contributors can work entirely in GitHub or [use an agent](./skills/docket/SKILL.md).

**3. Review the result.** Ask the contributor to link the issue with `Fixes #1` in the PR description, replacing `1` with the issue number. Under `## Evidence` or your [configured heading](./docs/invitations.md#optional-repository-settings), they describe what they observed.

> With one partially staged file and one new file, the count went from 0 to 2. The Git index stayed byte-for-byte identical.

The [review card](https://github.com/burakdede/docket-demo/pull/3#issuecomment-7714672357) separates that report from configured CI results. Filter open PRs by [`docket:review`](./docs/maintainers.md#review-queue) to find work waiting for you.

## Try the CLI on a live issue

[Install the CLI](./docs/maintainers.md#install), then run these read-only commands. They leave the demo untouched.

```sh
docket list burakdede/docket-demo
docket inspect burakdede/docket-demo#1 --json
```

The first command lists invited work. The second tells the signed-in user what to do. Here’s the relevant part of the owner’s response for [issue #1](https://github.com/burakdede/docket-demo/issues/1).

```json
{
  "issue": 1,
  "revision": 2,
  "state": "bound",
  "holder_login": "burakdede",
  "primary_pr": 3,
  "action": "RESUME"
}
```

`bound` means the issue already has a primary PR. The owner sees **RESUME** and continues on [PR #3](https://github.com/burakdede/docket-demo/pull/3). Other contributors see **OTHER** and can review that PR or choose another issue.

## Guides

| I want to… | Start here |
| --- | --- |
| Maintain a project | [Setup and review](./docs/maintainers.md) · [Invitations](./docs/invitations.md) · [Removal](./docs/rollback.md) |
| Contribute a fix | [Contributor guide](./docs/contributors.md) · [Local checks](./docs/configuration.md) |
| Evaluate Docket | [Trust boundaries](./docs/architecture.md) · [Pilot guide](./docs/pilot.md) · [Development](./CONTRIBUTING.md) · [MIT license](./LICENSE) |

**v0.0.1 preview** · Separate-account forks and live Claude Code support still need [verification](./docs/release.md).
