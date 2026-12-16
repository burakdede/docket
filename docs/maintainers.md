# Review one outside fix

## Install

For a GitHub-only setup, copy [the signal](../.github/workflows/docket_signal.yml) and [the writer](../.github/workflows/docket.yml) into `.github/workflows/` and review them together. You can skip the CLI. If you require GitHub Actions checks, [add the parent workflow names](./invitations.md#refresh-after-ci) to the writer before merging. Otherwise PRs can stay in `docket:checking` after CI finishes.

### Install the optional CLI

Install Git, Node.js 24 or newer and [GitHub CLI](https://cli.github.com/). Use the scoped package. The unscoped `docket` package belongs to another project.

Build the 0.2.0 candidate from a reviewed Docket checkout while release checks are pending. This uses a local tarball. You can omit the global install and use a temporary npm prefix for evaluation.

```sh
npm ci --ignore-scripts
npm run build
npm pack
npm install --global ./burakdede-docket-0.2.0.tgz
docket --version
```

Expect `0.2.0`. Sign in with `gh auth login` for GitHub reads. You can now [try the demo](../README.md#try-the-cli-on-a-live-issue).

### Upgrade from 0.0.1

1. Keep your current policy. Save the two workflow files and skill pins. In the target project run `docket init --dry-run`. Differences are expected. The installer refuses to overwrite a customized workflow.
2. Review [the exact writer diff](./upgrade_0_2_0.patch). For an unchanged 0.0.1 install, download the patch and run `git apply --check upgrade_0_2_0.patch` before `git apply upgrade_0_2_0.patch`. Otherwise port the label events, loop guard and both identical writer pins by hand. Preserve your CI workflow names, permissions and queue. Leave the signal unchanged.
3. Review the workflow PR, upgrade both [skills](./agents.md) and CLI users, then run **Actions → Docket → Run workflow** on the default branch. Confirm existing owners, primary PRs and branches. Placeholder-only evidence now needs a concrete observation or limitation. Existing manual work can continue on GitHub.
4. Only then enable [optional rules](./invitations.md#contribution-rules-for-v020). Older readers reject unknown keys. If an active brief changes, repeat the original `/docket open` with its scope and terms. Ask its holder to review and post `/docket accept`. Confirm the same PR before resuming. For recovery follow [rollback](./rollback.md).

### Enable Docket in your project

Switch to the root of your own public repository. If you have existing Docket workflows, [check for legacy leases](#move-from-legacy-leases) first.

```sh
docket init --dry-run
docket init
```

For required Actions checks, run the dry run first and use the exact names it lists. For example, replace the plain install above with `docket init --ci-workflow "CI" "Integration tests"`. Preview that selection by adding `--dry-run`. Only choose workflows that produce required checks. [See the terminal example](./ci_setup.png). If the writer already exists, [edit its triggers](./invitations.md#refresh-after-ci) in your workflow PR. Docket preserves local edits.

Review and merge both files under `.github/workflows/` together. Existing issues stay untouched until a maintainer posts `/docket open`.

The [PR signal](../templates/docket_signal.yml) has no token permissions. The [writer](../templates/docket.yml) reads fresh GitHub data without checking out PR code. Only reconciliation gets issue and PR write access to maintain comments and labels. Keep both Action references pinned to the same reviewed commit. Include GitHub Actions in Dependabot or Renovate updates and review permission changes. [Why two workflows?](./adr/0003-pr-signals.md)

## First invitation

Check assignees and linked PRs for overlap. You can [preview recent contributions](./commands.md#docket-preview) before installing. Choose one small issue. If it already explains the problem and expected result, post `/docket open` as a new comment and assign one contributor after agreeing on an approach.

Use `/docket open self` for work anyone can claim. The default claim lasts 72 hours. [Set limits and project rules](./invitations.md) before anyone starts.

## One fix from issue to review

**1. Ask for the result that matters.** A tool reported zero changed files. One file was partially staged and another was new. Counting both would be a bad fix if it changed what the user had staged. The [maintainer’s invitation](https://github.com/burakdede/docket-demo/issues/1#issuecomment-7714301867) made that risk explicit.

```text
/docket open
Goal: Include modified, partially staged and new files in the local verification count.
Exclude: Changing the staging area or publishing a commit.
Evidence: Show the count changing from zero to two and compare the index bytes before and after.
Review: Does the test prove the staged content survives?
```

**2. Check for work in progress.** The [issue card](https://github.com/burakdede/docket-demo/issues/1#issuecomment-7714310362) shows the owner and PR #3. Another volunteer can help test that PR. The owner can [resume the same branch](./commands.md#docket-resume) after feedback.

**3. Decide whether the result holds up.** The [author reports](https://github.com/burakdede/docket-demo/pull/3) that the count rose from zero to two and the index matched byte for byte. Docket evaluated no CI checks in this example. Open [the test diff](https://github.com/burakdede/docket-demo/pull/3/files) and check the assertions about both the index and staged content.

The README walkthrough uses excerpts from this public demo, the owner’s CLI and the v0.2.0 review card rendered locally. One account played both roles. The live demo may show the earlier layout. [See the current review card](./invitations.md#read-the-review-card).

## Review queue

The queue identifies who can act next. Filter open PRs with `is:pr is:open label:"docket:review"`.

| Label | Next step |
| --- | --- |
| `docket:attention` | Resolve conflicting ownership, incomplete data or blocked approval. |
| `docket:author` | Address feedback, scope, missing evidence or a failed check. |
| `docket:checking` | Wait for configured CI on this commit. |
| `docket:review` | Review the patch and decide whether the evidence is convincing. |

A check counts only when the name, provider and current head SHA match. Investigate missing signals or blocked approval after 30 minutes. Follow up after 14 days of author inactivity on requested changes. Time waiting for a reviewer never expires ownership.

After requesting changes, compare the new head with the reviewed commit. If the comparison is unavailable, use the full diff. A [re-review request](./invitations.md#respond-to-a-review) signals that the author has responded. The reviewer decides whether the change resolves the concern.

## Repair missed updates

Run **Actions → Docket → Run workflow** on the default branch. The scheduled job also revisits labeled issues every six hours. Check the job summary for the current revision. If GitHub throttles reads, wait for the rate limit to reset before retrying. Avoid starting work from an old card while live reads fail.

## Move from legacy leases

Run `docket init --dry-run` to identify competing workflows and preview compatible path rules. Review the proposed `imported` scope before copying it into `.github/docket.yml`. Keep shell commands and lease settings local.

Finish or reconfirm each lease with its contributor. Record the agreed owner as a GitHub assignment. Remove the old lease, label and verification workflows before installing Docket. Keep existing workspaces and local configuration.
