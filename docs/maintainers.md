# Review one outside fix

Start with a small issue in an area you maintain. Keep your existing templates, assignment bot, CI and branch rules.

1. **Check for overlap.** Look at the issue’s assignees and linked PRs. If someone owns the fix, direct new volunteers to reproduction or review.
2. **Name the decision.** Use the [example brief](../README.md#start-with-one-issue). Ask for the smallest observation that would distinguish a fix from a plausible patch.
3. **Choose a contributor.** Invite a short approach, then assign one person in GitHub. If the goal changes, ask the assignee to confirm the new scope before continuing.
4. **Review the evidence.** Compare the reported result with the exact diff and CI for the current commit. Check the assertion yourself. For the file-count example, ask whether partially staged files survive.

Request changes on the same PR. Compare the next commit against the version you reviewed. If a force push removed that comparison, review the full diff.

## Install

Build the [CLI](../README.md#local-development). At your public repository root, run `docket init --dry-run`, then `docket init`. Review and merge both files under `.github/workflows/` together. Existing issues stay untouched until a maintainer posts `/docket open`.

The [PR signal](../templates/docket_signal.yml) has no token permissions. The [writer](../templates/docket.yml) reads fresh GitHub data without checking out PR code. Only reconciliation gets issue and PR write access to maintain comments and labels. Keep both Action references pinned to the same reviewed commit. Include GitHub Actions in Dependabot or Renovate updates and review permission changes. [Why two workflows?](./adr/0003-pr-signals.md)

## Existing installations

Keep existing workspaces and leases until you’ve confirmed who owns each open change. Avoid adding the legacy workflow templates to a new project. Their labels and local receipts cannot establish readiness.

## Distribution

Use the [local build](../README.md#local-development). Release CI checks the tag and package without publishing.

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
