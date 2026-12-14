# Docket

**Invite help on GitHub issues you want fixed. Get a focused pull request with evidence you can check.**

Maintainers need help fixing bugs, but reviewing duplicate patches and chasing missing test results wears people down. Contributors with access to subsidized AI coding tools can produce a patch quickly. Finding a fix the project actually wants is harder.

Docket helps both sides agree on one GitHub issue before work starts. Maintainers set the scope and ask for a specific check. Contributors see who owns the issue, work by hand or with an agent, and bring the results back to the same PR.

[For maintainers](#for-maintainers) · [For contributors](#for-contributors) · [Try the CLI](#try-the-cli-on-a-live-issue)

In a [sample of 300 PRs](./docs/pr_sample.md), LangChain’s bot flagged **37 of 55 external PRs** for missing assignment. At Apache DataFusion, **4 issues** each had two PRs open at once.

<details>
<summary><strong>See the examples and counting method</strong></summary>

Of the 300 PRs, 214 came from outside contributors. The three projects handle contributions differently.

- **LangChain** asks contributors to wait for assignment. [Two PRs for the same issue](./docs/pr_sample.md#missing-assignment) received a [bot notice](https://github.com/langchain-ai/langchain/pull/42459#issuecomment-7673027647) on different days.
- **Apache DataFusion** welcomes parallel work. Seven contributors opened the eight PRs across those four issues. [See one pair](./docs/pr_sample.md#parallel-work).
- **pandas** already coordinates assignments. Among 38 external PRs with a closing link, no two authors targeted the same issue.

The sample measures assignment notices and overlap. It cannot tell us who used AI or how much time reviewers spent.

[Method and examples](./docs/pr_sample.md) · [All 300 records](./docs/pr_sample.csv)

</details>

## For maintainers

Start with one fix you have time to review. Your repository runs its own [GitHub Action](./docs/adr/0002-github-native.md). Keep your existing CI, templates, and merge rules. You need no server or Docket account.

**1. Install the workflows.** [Install the preview CLI](./docs/maintainers.md#install). From the root of your public repository, run the following commands, then review and merge the two generated workflows.

```sh
docket init --dry-run
docket init
```

**2. Invite help.** Suppose verification reports zero changed files even when you edit one file and add another. Post this comment on the issue.

```text
/docket open
Goal: Count local file changes
Exclude: Changing the index
Evidence: Show both counts
```

Wait for the [issue card](https://github.com/burakdede/docket-demo/issues/1), then assign one volunteer in GitHub. The same card updates to show the owner.

**3. Review the fix.** Filter PRs by `docket:review`. The [review card](https://github.com/burakdede/docket-demo/pull/3#issuecomment-7714672357) separates the author’s observations from configured checks on the latest commit. For this fix, check both the file count and whether staged changes survived.

<details>
<summary><strong>Who acts next? Read the PR labels</strong></summary>

| PR label | Who acts next |
| --- | --- |
| `docket:author` | The author adds evidence, fixes a failed check, or responds to feedback. |
| `docket:checking` | Wait for configured checks on this commit. |
| `docket:review` | A reviewer compares the diff with the requested outcome. |
| `docket:attention` | A maintainer resolves a conflict or missing information. |

</details>

<details>
<summary><strong>Let contributors claim small fixes</strong></summary>

Post `/docket open self` on an issue that already describes the fix. A volunteer replies `/docket claim` and waits for their name and deadline on the card. By default they have 72 hours to open a matching PR. A linked draft stops the clock.

[Renew, release, or limit claims](./docs/invitations.md#temporary-claims)

</details>

<details>
<summary><strong>Spot overlapping PRs before setup</strong></summary>

Run this [CLI](./docs/maintainers.md#install) command before adding workflows to a public repository. Replace `owner/repo` with its name.

```sh
docket preview owner/repo
```

Inspect linked issues and current assignees before inviting another fix. This command only reads GitHub.

[What the sample can tell you](./docs/commands.md#docket-preview)

</details>

<details>
<summary><strong>Change the scope or request another review</strong></summary>

If the goal changes, post a revised `/docket open` comment. The current owner confirms it with `/docket accept`. For ordinary review feedback, update the same PR, explain what changed, and request another review in GitHub.

[Respond to feedback](./docs/invitations.md#respond-to-a-review) · [Repair a missed update](./docs/maintainers.md#repair-missed-updates)

</details>

## For contributors

You can start entirely in GitHub. The CLI and coding agents are optional.

**1. Find an invitation.** Look for issues labeled `docket:ask` or `docket:available`. Read the brief and check linked PRs before editing.

- **Ask** — Propose an approach and wait for assignment.
- **Available** — Comment `/docket claim` and wait for your name and deadline on the card.
- **Already owned** — Offer to test the existing PR or choose another issue.

**2. Reproduce the problem.** Work by hand or use an agent if the project allows it. Stay inside the agreed scope. Run the same check before and after the change, inspect the diff yourself, and report any check you couldn’t run.

<details>
<summary><strong>Hand an issue to a coding agent</strong></summary>

Paste the issue URL into an existing session with this request.

> Check that I own the issue. Stop if ownership or scope is unclear. If there’s a PR, read the feedback and continue there. Otherwise reproduce the bug and make the smallest fix within scope. Ask before running project commands. Show me the diff, before-and-after results, and anything you couldn’t verify. Leave publishing to me.

If ownership is unclear, stop and ask the maintainer. The [Docket skill](./skills/docket/SKILL.md) makes these checks repeatable. For a local workspace, see [grab](./docs/commands.md#docket-grab) and [verify](./docs/commands.md#docket-verify).

</details>

<details>
<summary><strong>Prepare a fix locally and preview a draft PR</strong></summary>

For an issue assigned to you, replace the example repository and issue number. Run the first command, then switch to the workspace it prints.

```sh
docket grab owner/repo#42
```

Make your edits. Verify the patch with your own observation, then preview the submission.

```sh
docket verify --evidence "0 → 2"
docket submit --json
```

If checks need approval, review the commands before repeating [verify](./docs/commands.md#docket-verify) with `--trust-project`. Only [interactive submission](./docs/commands.md#docket-submit) can push the patch and open a draft.

</details>

**3. Open one PR.** Follow the project’s template and disclosure rules. Link the issue and include your observations under `## Evidence` or the [configured heading](./docs/invitations.md#optional-repository-settings). Here’s an example for [issue #1](https://github.com/burakdede/docket-demo/issues/1).

```markdown
Fixes #1

## Evidence
Files: 1 edited, 1 new
Before: 0 counted
After: 2 counted
Git index: unchanged
```

After feedback, update the same PR and explain what changed. If the owner or scope changes, confirm the new brief before continuing.

## Try the CLI on a live issue

[Install the CLI](./docs/maintainers.md#install) and sign in with `gh auth login`. These commands list invitations and check whether you can start work. They leave the demo untouched.

```sh
repo=burakdede/docket-demo
docket list "$repo"
docket inspect "$repo#1" --json
```

The owner’s response includes these fields.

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

**Why RESUME?** Issue #1 already has [PR #3](https://github.com/burakdede/docket-demo/pull/3). The owner continues there. If you’re signed in as someone else, expect **OTHER**. You can review that PR or pick another issue.

## Guides

**Maintainers** · [Setup and review](./docs/maintainers.md) · [Issue commands](./docs/invitations.md#issue-commands) · [Removal](./docs/rollback.md)<br>
**Contributors** · [Your first fix](./docs/contributors.md) · [CLI reference](./docs/commands.md) · [Local checks](./docs/configuration.md)<br>
**Project** · [Trust boundaries](./docs/architecture.md) · [Pilot guide](./docs/pilot.md) · [Development](./CONTRIBUTING.md) · [MIT license](./LICENSE)

**v0.0.1 preview** · Separate-account forks and live Claude Code support still need [verification](./docs/release.md).
