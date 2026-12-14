# Docket

**Docket shows contributors where to start and maintainers what’s ready for review.**

A pull request can be the first time a contributor learns they needed an assignment or someone else was already working on the issue.

In a [sample of 300 pull requests](./docs/pr_sample.md) across three open source projects, 214 came from outside contributors. Two patterns stood out.

- **Missing assignment.** LangChain’s bot flagged **37 of 55** external PRs because the author wasn’t assigned. [See the notice](https://github.com/langchain-ai/langchain/pull/42459#issuecomment-7673027647).
- **Parallel work.** At Apache DataFusion, **7 contributors** opened **8 PRs** across **4 issues**. Each issue had two PRs open at once. The project welcomes parallel work. [See one pair](./docs/pr_sample.md#parallel-work).

Docket makes those expectations visible before the first commit. Invite help on an issue, show existing work, and agree on what evidence to bring to review.

[Install the preview](./docs/maintainers.md#install) · [See a live issue](https://github.com/burakdede/docket-demo/issues/1) · [Try the CLI](#try-the-cli-on-a-live-issue)

Each public repository runs its own [GitHub Action](./docs/adr/0002-github-native.md). Keep your existing templates, CI, and merge rules. Contributors can work entirely in GitHub. There’s no Docket account or server to run.

## Start with one issue

Suppose your verification tool reports **0 changed files** even though you edited one file and created another. Here’s how to ask for a fix you can review.

### 1. Invite a contributor

After [installing the workflows](./docs/maintainers.md#install), post this comment on the issue.

```text
/docket open
Goal: Count local file changes
Exclude: Changing the index
Evidence: Show both counts
```

Docket posts one status comment. Assign a volunteer in GitHub and the same comment updates to show who’s working on the fix.

### 2. Link the fix

The contributor opens a PR against the default branch. For [issue #1](https://github.com/burakdede/docket-demo/issues/1), they include the following in the PR description. Use your project’s [configured heading](./docs/invitations.md#optional-repository-settings) if it differs.

```markdown
Fixes #1

## Evidence
Files: 1 edited, 1 new
Before: 0 counted
After: 2 counted
Git index: unchanged
```

### 3. Find the next review

Open the [live review card on PR #3](https://github.com/burakdede/docket-demo/pull/3#issuecomment-7714672357). Docket separates what the author reported from checks on the current commit. You decide whether the fix is correct.

| PR label | Who acts next |
| --- | --- |
| `docket:author` | The author adds evidence, fixes a failed check, or responds to feedback. |
| `docket:checking` | Wait for configured checks on this commit. |
| `docket:review` | A reviewer compares the diff with the requested outcome. |
| `docket:attention` | A maintainer resolves a conflict or missing information. |

## Other ways to use Docket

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

<details>
<summary><strong>Hand an issue to a coding agent</strong></summary>

Paste the issue URL into an existing session with this request.

> Check that I own the issue. If there’s a PR, read the feedback and continue there. Otherwise reproduce the bug, make the smallest fix, and show me the diff and evidence. Ask before running project commands or publishing.

If ownership is unclear, stop and ask the maintainer. The [Docket skill](./skills/docket/SKILL.md) makes these checks repeatable. For a local workspace, see [grab](./docs/commands.md#docket-grab) and [verify](./docs/commands.md#docket-verify).

</details>

<details>
<summary><strong>Change the scope or request another review</strong></summary>

If the goal changes, post a revised `/docket open` comment. The current owner confirms it with `/docket accept`. For ordinary review feedback, update the same PR, explain what changed, and request another review in GitHub.

[Respond to feedback](./docs/invitations.md#respond-to-a-review) · [Repair a missed update](./docs/maintainers.md#repair-missed-updates)

</details>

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
