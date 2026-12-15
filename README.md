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

**Watch issue #41 go from a maintainer’s invitation to a contributor’s work list.**

![Terminal recording of a maintainer inviting help on issue #41 and a contributor checking the scope and ownership before claiming it.](./docs/invitation.gif)

[Check live availability](https://github.com/burakdede/docket/issues/41#issuecomment-7717103546) · [Terminal recording](./docs/invitation.cast) · [Try it yourself](#try-the-cli-on-a-live-issue)

## For maintainers

Start with one fix you have time to review. Your repository runs its own [GitHub Action](./docs/adr/0002-github-native.md). Keep your existing CI, templates, and merge rules. You need no server or Docket account.

**1. Install once.** Copy [docket_signal.yml](./.github/workflows/docket_signal.yml) and [docket.yml](./.github/workflows/docket.yml) into `.github/workflows/` in your public repository. Keep both names, review the [permissions](./docs/maintainers.md#enable-docket-in-your-project), then merge.

Prefer the [CLI](./docs/maintainers.md#install)? Preview recent PRs without changing anything, then generate the same files from your repository root.

```sh
docket preview owner/repo
docket init --dry-run
docket init
```

**2. Publish a task.** If the issue already describes the fix, comment `/docket open` and assign someone in GitHub. Or use the [maintainer skill](./skills/docket-maintainer/SKILL.md) in your existing session.

> Read this issue, check for existing PRs, and inspect the implementation and tests. Draft a Docket invitation with a small regression test and clear limits. Leave posting to me.

**Example.** Open a GitHub issue with a reproducible problem and acceptance criteria. Take [Docket’s own issue #41](https://github.com/burakdede/docket/issues/41). `docket preview` flags two people working on the same issue only while both PRs are open. Once they close, the report can’t distinguish parallel work from a contributor picking up an abandoned fix.

We linked two real PR pairs and the tests to extend. Then we [posted this comment](https://github.com/burakdede/docket/issues/41#issuecomment-7717094133) to let one volunteer claim the work.

```text
/docket open self
Goal: Find past PR overlap by issue
Exclude: Changing current counts or adding API calls
Evidence: Show both timelines and the regression test
```

Docket adds `docket:available`. The first confirmed claimant gets 72 hours by default to open a linked PR. To choose the contributor yourself, use `/docket open` and assign them in GitHub. For a more detailed brief, add one [`Accept:` line per outcome](./docs/invitations.md) and a `Review:` question.

**3. Review the result.** A passing test should distinguish [two sequential attempts](./docs/pr_sample.md#missing-assignment) from [two overlapping PRs](./docs/pr_sample.md#parallel-work), even after all four close. Check that the existing count of currently open conflicts stays at zero in both fixtures.

Search GitHub for `is:pr is:open label:"docket:review"`. [This review card from a separate demo](https://github.com/burakdede/docket-demo/pull/3#issuecomment-7714672357) shows how Docket separates author observations from configured checks.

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

In your existing coding session, use the [contributor skill](./skills/docket/SKILL.md) or paste this request with the repository URL.

> Find up to three available Docket issues with clear boundaries and a test I can run. Explain which one you recommend. Wait for me to choose before claiming anything.

Once you choose, ask your agent to take the next step.

> Check ownership, claim the issue if available, and wait for confirmation. Reproduce the failure, fix it, and show me the diff, test results, and draft PR. Leave publication to me.

You can also work entirely in GitHub. Both the CLI and the skills are optional.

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

Only after the card confirms you own #41, run the following command and switch to the workspace it prints.

```sh
docket grab burakdede/docket#41
```

Make your edits. Replace the sample observation with your actual result, then preview the submission.

```sh
docket verify --evidence "0 sequential, 1 parallel"
docket submit --json
```

If checks need approval, review the commands before repeating [verify](./docs/commands.md#docket-verify) with `--trust-project`. Only [interactive submission](./docs/commands.md#docket-submit) can push the patch and open a draft.

</details>

**3. Open one PR.** Follow the project’s template and disclosure rules. Link the issue and report actual results under `## Evidence` or the [configured heading](./docs/invitations.md#optional-repository-settings). For #41, this is the expected behavior to test.

```markdown
Fixes #41

## Evidence
After both PRs close:
- Sequential pair: 0 overlaps
- Parallel pair: 1 overlap
- Current conflicts: 0 for each
```

Include the failing test before the fix, the passing run afterward, and the JSON for both cases. If a check fails, say so.

**4. Address feedback on the same PR.** Ask your agent to read the open threads and explain what changed since review. With the CLI, [`docket resume owner/repo#42`](./docs/commands.md#docket-resume) prepares the PR commit and feedback. Review the changes, push to your existing branch, then request another review. If the owner or scope changes, confirm the new brief before continuing.

## Try the CLI on a live issue

[Install the CLI](./docs/maintainers.md#install) and sign in with `gh auth login`. These commands only read GitHub.

```sh
repo=burakdede/docket
docket list "$repo" --state available
docket inspect "$repo#41" --json
```

The [recording](./docs/invitation.cast) uses one account in both roles and shortens idle time. Replay it locally with `asciinema play docs/invitation.cast`.

At recording time, [#41](https://github.com/burakdede/docket/issues/41) was available. `ASK` means request the claim and wait. Start only when a fresh check shows `START` for your account.

If the issue has since been claimed, `OTHER` points you to someone else’s work. If you already have a linked PR, `RESUME` means continue there. [All decisions](./docs/invitations.md#agent-handoff)

## Guides

**Maintainers** · [Setup and review](./docs/maintainers.md) · [Issue commands](./docs/invitations.md#issue-commands) · [Removal](./docs/rollback.md)<br>
**Contributors** · [Your first fix](./docs/contributors.md) · [CLI reference](./docs/commands.md) · [Local checks](./docs/configuration.md)<br>
**Project** · [Trust boundaries](./docs/architecture.md) · [Pilot guide](./docs/pilot.md) · [Development](./CONTRIBUTING.md) · [MIT license](./LICENSE)

**v0.0.1 preview** · Separate-account forks and live Claude Code support still need [verification](./docs/release.md).
