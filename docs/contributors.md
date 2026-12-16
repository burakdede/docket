# Contribute a fix

Read the project’s contribution and security policies first. Use its private reporting process for sensitive issues.

## Decide whether to start

```mermaid
flowchart TD
    A[Check the issue card] -->|Available| B[Comment /docket claim]
    A -->|Selection| C[Propose an approach]
    A -->|Someone else owns it| D[Coordinate with the owner]
    B --> E[Wait for confirmed ownership]
    C --> E
    A -->|You own it| F{Existing PR?}
    E --> F
    F -->|Yes| G[Continue on the same PR]
    F -->|No| H[Reproduce the problem]
```

**Before editing**, check the assignee and linked PRs. On `docket:available`, comment `/docket claim` and wait for your name and deadline. On `docket:ask`, propose an approach and wait for assignment. A copied comment can be stale. Read the invitation’s project rules before involving an agent. If the label reserves the issue for manual work, you can still contribute yourself.

In an existing session, use [the current contributor skill](./agents.md). It checks `inspect --agent` and uses `grab --assisted` or `resume --assisted` so it can work without launching another client. If the CLI lacks these options, upgrade both the CLI and skill or continue manually on GitHub.

[Watch the read-only CLI walkthrough](./commands.md#docket-inspect-and-docket-list) or [install the CLI](./maintainers.md#install). Replace the repository and issue number below. Only the last command can request a claim.

```sh
docket list owner/repo --state available
docket inspect owner/repo#42 --json
docket grab owner/repo#42
```

## When the maintainer only wants a reproduction

Review the input, versions and result for sensitive information. Post them on the issue with any limitations, then release your claim with `/docket release`. The maintainer can withdraw the invitation or invite a fix. No PR is needed.

## Show what changed

Before requesting review, reproduce the problem where possible. Keep the patch focused. Target the default branch and link one issue in the PR description with `Fixes #42` (use your issue number). Describe what you observed under `## Evidence` or the project’s [configured heading](./invitations.md#optional-repository-settings).

> With one edited file and one untracked test, the count changed from 0 to 2. The Git index matched byte for byte. I verified this on macOS and haven’t tried Linux.

One specific result is enough. Docket ignores placeholder bullets and bare statements such as “Tests pass.” A limitation such as “Could not reproduce because the fixture requires macOS” can still go to review.

Link the test or run. State what prevented reproduction if needed. Follow the project’s disclosure and sign-off requirements. Review the full patch before publishing.

[Preview the draft](./commands.md#docket-submit). If an agent drafted the evidence, [confirm the observation](./commands.md#confirm-an-agents-evidence) before publishing.

**After feedback**, use [`docket resume`](./commands.md#docket-resume) or your existing checkout to update the same branch and PR. Describe the new observation and request another review. If the brief changed, confirm the new scope first.

The [optional CLI](./commands.md#docket-verify) can inspect unpublished changes. Your project’s own CI and review process still apply.
