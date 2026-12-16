# Docket

**Agree on who’s fixing a bug and how to show it’s fixed.**

Docket is a GitHub Action for public repositories. Invite help on an issue and ask for a specific result. Contributors and coding agents see who’s already working on it. Reviewers get the original request, the author’s observations and configured CI results in one PR comment.

Keep your PR templates and merge rules. No Docket account, server or contributor CLI required.

[Demo PR](https://github.com/burakdede/docket-demo/pull/3#issuecomment-7714672357) · [Try it locally](./docs/try.md) · [Install](./docs/maintainers.md#install) · [FAQ](#faq)

![A maintainer asks for a count of two files and an unchanged Git index. The owner sees an existing PR. The review card shows what the author observed and what the reviewer still needs to decide.](./docs/github-workflow.gif)

[Issue #1](https://github.com/burakdede/docket-demo/issues/1#issuecomment-7714301867) · [Test in PR #3](https://github.com/burakdede/docket-demo/pull/3/files) · [Text walkthrough](./docs/maintainers.md#one-fix-from-issue-to-review)

*Single-account demo with a locally rendered v0.2.0 review card. [Two-account testing is pending.](./docs/release.md#two-account-drill)*

## Try one issue

**Maintainers** · [Install two workflows](./docs/maintainers.md#install), then post a new comment on a bug you want fixed. In this example, a file counter misses a partially staged file and a new file.

```text
/docket open
Evidence: Count 0 → 2, index unchanged.
```

Assign someone in GitHub. To let volunteers claim the issue, open it with `/docket open self` instead. Omit the evidence line if the issue already explains what to check.

**Contributors** · Check for an owner or linked PR first. On `docket:available`, comment `/docket claim` and wait for confirmation. On `docket:ask`, propose an approach and wait for assignment. [Link your PR](./docs/contributors.md#show-what-changed) with `Fixes #42` using the actual issue number. Under `## Evidence`, describe what you observed or couldn’t verify.

**Reviewers** · Find ready PRs with `is:pr is:open label:"docket:review"`. In the example, the author reports that both files were counted. [Do the assertions also show that staged content survived?](./docs/try.md#read-the-test-as-a-reviewer)

## Working with coding agents

Reserve labeled issues for manual work, ask for a human-written description, or request AI disclosure. [Codex and Claude Code](./docs/agents.md) can check the rules before editing and resume the same PR after feedback. Contributors can use GitHub alone.

[Policies](./docs/invitations.md#contribution-rules-for-v020) · [Queue](./docs/maintainers.md#review-queue) · [Checks](./docs/configuration.md) · [All guides](./docs/README.md)

## Try the CLI on a live issue

[Install the optional CLI](./docs/maintainers.md#install-the-optional-cli) and sign in with `gh auth login`, or [watch the screencast](./docs/commands.md#docket-inspect-and-docket-list). Both commands are read-only. Replace `owner/repo` with your public repository to preview its 50 newest PRs.

```sh
docket inspect burakdede/docket-demo#1
docket preview owner/repo
```

**v0.2.0 candidate** · [Release checks](./docs/release.md) · [Upgrade](./docs/maintainers.md#upgrade-from-001) · [Contribute](./CONTRIBUTING.md) · [MIT](./LICENSE)

## FAQ

<details>
<summary><strong>Why add Docket if we already use labels, assignees and PR templates?</strong></summary>

Docket helps when reviewers chase missing results or volunteers find an existing PR too late. It carries an issue-specific request into the PR, keeps temporary claims separate from assignments and shows [who acts next](./docs/maintainers.md#review-queue).

</details>

<details>
<summary><strong>Does this replace CI or a code review bot? What does “ready” mean?</strong></summary>

Keep your CI and review tools. “Ready” means Docket found no outstanding blocker under the configured rules. A specific limitation can count as a report. A bare “Tests pass” cannot. The card separates author statements from checks matched to the provider, name and current commit. An author’s report can be stale. Reviewers still judge test quality and correctness. [Read the card](./docs/invitations.md#read-the-review-card)

</details>

<details>
<summary><strong>Does it block unsolicited PRs or prevent two people from coding?</strong></summary>

No. Anyone can still open a PR. Docket shows ownership and tracks one primary PR per invitation. If you welcome competing approaches, use it only where you want a single owner. [How ownership works](./docs/invitations.md#ownership)

</details>

<details>
<summary><strong>What if someone claims an issue and disappears?</strong></summary>

Self-service claims last 72 hours by default. A contributor can renew once or release early. The timer stops when Docket links a matching PR, including a draft. Native GitHub assignments stay in place. [Claim rules](./docs/invitations.md#temporary-claims)

</details>

<details>
<summary><strong>Can it tell whether someone used AI?</strong></summary>

No. Docket can stop its managed agent operations on protected issues and prompt contributors about disclosure. It cannot police external tools or establish authorship. [Policy boundaries](./docs/adr/0006-contribution-policy.md)

</details>

<details>
<summary><strong>Why two workflows, and what gets write access?</strong></summary>

The PR signal has no token permissions. The default-branch workflow reads GitHub data. Only its reconciliation job gets issue and PR write permissions to maintain labels and comments. It never checks out PR code. Local project commands run with your own permissions. [Workflow permissions](./docs/maintainers.md#enable-docket-in-your-project) · [Local trust boundaries](./docs/architecture.md)

</details>

<details>
<summary><strong>What does it cost, and can we remove it?</strong></summary>

Docket requires no database or AI subscription. Workflows consume GitHub Actions resources and API requests, including some events outside invited work. [Hand off active work and remove both workflows](./docs/rollback.md) whenever you choose.

</details>

<details>
<summary><strong>Does this save maintainers time?</strong></summary>

We don’t know yet. Our [300-PR sample](./docs/pr_sample.md) shows assignment notices and overlapping work. It doesn’t measure time saved. The [pilot plan](./docs/pilot.md) counts setup, failed attempts and follow-up alongside accepted changes.

</details>
