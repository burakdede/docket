# Review one outside fix

## Install

For a GitHub-only setup, copy [the signal](../.github/workflows/docket_signal.yml) and [the writer](../.github/workflows/docket.yml) into `.github/workflows/` and review them together. You can skip the CLI.

For the CLI, install Git, Node.js 24 or newer and [GitHub CLI](https://cli.github.com/). Use the scoped package. The unscoped `docket` package belongs to another project.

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

Review and merge both files under `.github/workflows/` together. Existing issues stay untouched until a maintainer posts `/docket open`.

The [PR signal](../templates/docket_signal.yml) has no token permissions. The [writer](../templates/docket.yml) reads fresh GitHub data without checking out PR code. Only reconciliation gets issue and PR write access to maintain comments and labels. Keep both Action references pinned to the same reviewed commit. Include GitHub Actions in Dependabot or Renovate updates and review permission changes. [Why two workflows?](./adr/0003-pr-signals.md)

## First invitation

Check assignees and linked PRs for overlap. For a wider sample, [preview recent contributions](./commands.md#docket-preview). Pick a small issue and [post the brief](../README.md#for-maintainers). Assign one person after agreeing on an approach.

Review the reported result against the diff and current CI. For [issue #41](https://github.com/burakdede/docket/issues/41), check that sequential attempts stay out of the overlap report even when both PRs target the same issue. Request changes on the same PR. If a force push makes the previous comparison unavailable, review the full diff.

## Review queue

The queue identifies who can act next. Filter open PRs with `is:pr is:open label:"docket:review"`.

| Label | Next step |
| --- | --- |
| `docket:attention` | Resolve conflicting ownership, incomplete data or blocked approval. |
| `docket:author` | Address feedback, scope, missing evidence or a failed check. |
| `docket:checking` | Wait for configured CI on this commit. |
| `docket:review` | Review the patch and decide whether the evidence is convincing. |

A check counts only when the name, provider and current head SHA match. Investigate missing signals or blocked approval after 30 minutes. Follow up after 14 days of author inactivity on requested changes. Time waiting for a reviewer never expires ownership.

## Repair missed updates

Run **Actions → Docket → Run workflow** on the default branch. The scheduled job also revisits labeled issues every six hours. Check the job summary for the current revision. If GitHub throttles reads, wait for the rate limit to reset before retrying. Avoid starting work from an old card while live reads fail.

## Move from legacy leases

Run `docket init --dry-run` to identify competing workflows and preview compatible path rules. Review the proposed `imported` scope before copying it into `.github/docket.yml`. Keep shell commands and lease settings local.

Finish or reconfirm each lease with its contributor. Record the agreed owner as a GitHub assignment. Remove the old lease, label and verification workflows before installing Docket. Keep existing workspaces and local configuration.
