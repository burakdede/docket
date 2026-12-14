# Review one outside fix

## Install

Build the preview from this repository with Git, Node.js 24, and npm. The unscoped npm package `docket` belongs to another project.

```sh
git clone https://github.com/burakdede/docket.git
cd docket
npm ci --ignore-scripts
npm run build
npm pack
npm install --global ./burakdede-docket-0.0.1.tgz
docket --version
```

Expect `0.0.1`. Sign in with `gh auth login` for GitHub reads. You can now [try the demo](../README.md#try-the-cli-on-a-live-issue).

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
