# Contribute a fix

Read the project’s contribution and security policies first. Use its private reporting process for sensitive issues.

## Decide whether to start

```mermaid
flowchart TD
    A[Read the issue card] --> B{Who owns the work?}
    B -->|Someone else| C[Check their PR or pick another issue]
    B -->|No owner| D{How does the maintainer choose?}
    D -->|Self-service| E[Comment /docket claim]
    D -->|Selection| F[Propose an approach]
    E --> G[Wait for confirmed ownership]
    F --> G
    B -->|You| H{Is there a linked PR?}
    G --> H
    H -->|Yes| I[Continue on the existing branch]
    H -->|No| J[Reproduce the problem and prepare a fix]
```

**Before editing**, check the assignee and linked PRs. On `docket:available`, comment `/docket claim` and wait for your name and deadline. On `docket:ask`, propose an approach and wait for assignment. A copied comment can be stale. Give an agent the same issue, project instructions and limits you would use yourself.

If you use the [CLI](./maintainers.md#install), replace the repository and issue number below. Only the last command requests a claim.

```sh
docket list owner/repo --state available
docket inspect owner/repo#42 --json
docket grab owner/repo#42
```

## Show what changed

Before requesting review, reproduce the problem where possible. Keep the patch focused. Target the default branch and link one issue in the PR description with `Fixes #42` (use your issue number). Describe what you observed under `## Evidence` or the project’s [configured heading](./invitations.md#optional-repository-settings).

> With one edited file and one untracked test, the count changed from 0 to 2. The index tree stayed identical. I verified this on macOS and haven’t tried Linux.

Link the test or run. State what prevented reproduction if needed. Follow the project’s disclosure and sign-off requirements. Review the full patch before publishing.

If an agent drafted the evidence, [confirm the observation](./commands.md#confirm-an-agents-evidence) before publishing.

**After feedback**, use [`docket resume`](./commands.md#docket-resume) or your existing checkout to update the same branch and PR. Describe the new observation and request another review. If the brief changed, confirm the new scope first.

The [optional CLI](./commands.md#docket-verify) can inspect unpublished changes. Your project’s own CI and review process still apply.
