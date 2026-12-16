# Docket

**Avoid duplicate pull requests. Give reviewers the evidence they asked for.**

Docket is a GitHub Action for coordinating open source contributions. Maintainers pick the issues, confirm an owner and say how to verify the fix. Contributors and coding agents see which work is wanted, who’s already working on it and what counts as done.

[See an issue](https://github.com/burakdede/docket-demo/issues/1#issuecomment-7714301867) · [See the resulting PR](https://github.com/burakdede/docket-demo/pull/3#issuecomment-7714672357) · [Set up Docket](#for-maintainers) · [Find a fix](#for-contributors) · [Install the CLI](#try-the-cli-on-a-live-issue)

![GitHub walkthrough showing an invitation, a claim, the owner and existing PR a second contributor would see, and the evidence a reviewer receives.](./docs/github-workflow.gif)

[25-second walkthrough](./docs/github-workflow.gif) · Real GitHub examples from [Docket #41](https://github.com/burakdede/docket/issues/41), [demo #8](https://github.com/burakdede/docket-demo/issues/8#issuecomment-7715153790) and [demo #1](https://github.com/burakdede/docket-demo/issues/1#issuecomment-7714310362). One account played both roles. The test ran locally.

## From “tests pass” to “my staged changes survived”

A verification tool counts zero changed files. There are two. The maintainer wants an accurate count **without disturbing what the user has staged**.

On [issue #1](https://github.com/burakdede/docket-demo/issues/1#issuecomment-7714301867), the maintainer sets the scope in a comment and uses GitHub’s assignee field to confirm ownership.

```text
/docket open
Goal: Include modified, partially staged and new files in the local verification count.
Exclude: Changing the staging area or publishing a commit.
Evidence: Show the count changing from zero to two and compare the index bytes before and after.
Review: Does the test prove the staged content survives?
```

Docket carries that request into [PR #3](https://github.com/burakdede/docket-demo/pull/3#issuecomment-7714672357). The reviewer can go straight to the [four assertions in the test](https://github.com/burakdede/docket-demo/pull/3/files).

| | 🟢 Ready for review · PR #3 |
|---|---|
| **Requested** | Count both files and compare the Git index before and after. |
| **Contributor reports** | The count went from 0 to 2. The index was byte-for-byte identical. The focused test passed. |
| **Docket observed** | One file changed at `48cc4c4`. No path restrictions were configured. Docket didn’t evaluate CI. |
| **Reviewer decides** | Does the test prove the staged content survives? |

## For maintainers

**Get help on the issues you want fixed, with the evidence you need to review them.**

1. **Install once.** Copy [docket_signal.yml](./.github/workflows/docket_signal.yml) and [docket.yml](./.github/workflows/docket.yml) into `.github/workflows/`, or run [`docket init`](./docs/maintainers.md#install). Review the [permissions and security model](./docs/architecture.md) and merge both files.
2. **Invite help.** Comment `/docket open` on an existing issue and assign a contributor in GitHub. Use `/docket open self` to let someone claim it for 72 hours by default. [Add acceptance criteria or limits](./docs/invitations.md) when the issue needs more detail. See [optional contribution rules](./docs/invitations.md#contribution-rules-for-v020) before enabling v0.2.0 settings.
3. **Review when ready.** Search GitHub for `is:pr is:open label:"docket:review"`. Review and merge as usual.

Start with one issue. Docket runs in your public repository through GitHub Actions. Keep your CI, templates and merge rules. You need no hosted service, database, Docket account or AI API key.

| PR label | Who acts next |
|---|---|
| `docket:author` | The contributor addresses feedback, missing evidence or a failed check. |
| `docket:checking` | Wait for configured checks on the current commit. |
| `docket:review` | A reviewer compares the patch with the requested outcome. |
| `docket:attention` | A maintainer resolves a conflict or missing information. |

To draft an invitation with the [maintainer skill](./docs/agents.md#install-the-optional-skills), try this request.

> Inspect this issue, linked PRs and existing tests. Draft a Docket invitation with a regression test, clear limits and one question for review. Leave posting to me.

## For contributors

**Know your contribution is wanted before you spend an afternoon building it.**

1. Find an issue labeled `docket:available`. If it already has an owner, check the linked PR before starting another fix.
2. Comment `/docket claim`. Wait for your name and deadline on the issue.
3. Reproduce the problem, implement the agreed change and repeat the check.
4. Open a PR with `Fixes #42` (use your issue number) and the requested observation under `## Evidence`. Follow the [project’s guidelines](./docs/contributors.md).

Prefer to stay in your editor? Copy **Continue in Codex or Claude Code** from the issue card. The [optional skills](./docs/agents.md) can also find work for you.

> Find three available Docket issues in this repository. Recommend one based on scope and reproducibility. Wait for my approval before claiming it.

[See the full workflow](./docs/contributors.md) · [Verify the patch](./docs/commands.md#docket-verify) · [Preview a draft](./docs/commands.md#docket-submit) · [Resume after review](./docs/commands.md#docket-resume)

## Why use Docket?

Writing a patch is often faster than figuring out whether somebody else is already writing it. Docket connects the tools maintainers already use, from the first invitation through review.

| Existing tool | What Docket adds |
|---|---|
| `good first issue` | Current availability, scope and ownership. |
| GitHub assignees | Expiring claims that preserve existing assignments. |
| PR templates | Evidence requested for this specific issue before work starts. |
| CI checks | Configured results tied to the current commit and agreed scope. |
| `AGENTS.md` | A live decision on whether to start, wait or resume an existing PR. |
| Review bots | Coordination before anyone writes a patch. |

In a [sample of 300 PRs](./docs/pr_sample.md), LangChain’s bot flagged **37 of 55 external PRs** for missing assignment. Apache DataFusion had **4 issues** with overlapping PRs. Some projects welcome parallel work. The sample measures coordination patterns. It cannot establish wasted time or AI use.

## Try the CLI on a live issue

With Node.js 24 or newer, Git and [GitHub CLI](https://cli.github.com/) installed, use the [candidate installation steps](./docs/maintainers.md#install) and try these read-only commands. Sign in with `gh auth login` if needed.

```sh
docket --version
docket list burakdede/docket --state available
docket inspect burakdede/docket#41
docket inspect burakdede/docket-demo#1
```

![Terminal showing the scope and evidence requested for issue 41, then the owner and existing PR on demo issue 1.](./docs/invitation.gif)

At recording time, [#41](https://github.com/burakdede/docket/issues/41) was open for a claim. [Demo #1](https://github.com/burakdede/docket-demo/issues/1) already had an owner and [PR #3](https://github.com/burakdede/docket-demo/pull/3). Check the current owner before starting.

[Replay the terminal session](./docs/invitation.cast) · [Request one claim](./docs/commands.md#docket-grab) · [Alternative install](./docs/maintainers.md#install)

**v0.2.0 candidate** · [Upgrade from 0.0.1](./docs/maintainers.md#upgrade-from-001) before adding [project rules](./docs/invitations.md#contribution-rules-for-v020). See [verification status](./docs/release.md) for the separate-account and client checks.

[Maintainer guide](./docs/maintainers.md) · [Contributor guide](./docs/contributors.md) · [Local checks](./docs/configuration.md) · [Removal](./docs/rollback.md) · [Pilot](./docs/pilot.md) · [Development](./CONTRIBUTING.md) · [MIT license](./LICENSE)
