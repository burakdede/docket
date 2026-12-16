# Invitation policy

Put the command on the first line of a new issue comment. Edits and quoted commands are ignored.

```text
/docket open
Goal: Include new and modified files in verification.
Accept: Include untracked source files.
Accept: Exclude ignored files.
Exclude: Changing the Git index.
Evidence: Show file counts and compare the index before and after.
```

Omit the fields to reuse the issue title and body. An empty issue needs a goal. Repeat `Accept:` for each testable outcome. Changing a criterion revises the brief. Repeat `Exclude:` for multiple constraints. Add `Review:` for a specific question. An explicit goal makes the comment the source of the brief.

Selection is the default. Use `/docket open self` for self-service work. A claim lasts 72 hours and each contributor may hold one per repository. A request alone grants no permission.

## Issue commands

| Command | Who can use it |
| --- | --- |
| `/docket open` | Maintainers publish or refresh the brief. |
| `/docket assign @lee` | Maintainers select someone who has commented on the issue. |
| `/docket accept` | The holder confirms a revised brief. |
| `/docket primary #87` | Maintainers select a linked PR after checking its author. |
| `/docket pause` or `/docket resume` | Maintainers stop or restart new work. |
| `/docket withdraw` | Maintainers retire the invitation. Existing assignments and PRs stay in GitHub. |

For time-limited work, see [temporary claims](#temporary-claims).

## Optional repository settings

Add `.github/docket.yml` on the default branch only for exceptions. This example maps an existing PR heading and defines a scope for `/docket open scope=cli`.

```yaml
version: 1
evidence_heading: Testing
scopes:
  cli:
    allow: ["src/**", "tests/**"]
    deny: ["src/generated/**"]
```

Set `self_claim_hours` from 24 to 336 and `max_self_claims_per_user` from 1 to 5. Each optional entry in `checks` needs the observed numeric `app_id` and exact check `name`. Keep shell commands in local configuration.

An invalid update suspends decisions. The last valid policy remains available for display. A changed brief needs a fresh invitation and the holder’s acceptance.

### Contribution rules for v0.2.0

Upgrade the writer, CLI and skills before enabling these settings. Older readers reject new keys. Remove the additions before rollback. No changes are needed to keep the current defaults.

Each example stands alone. To combine them, keep one `version` and group both contribution fields under one `contributions` key.

Reserve labels for manual work. Matching uses the whole label, ignoring case and surrounding spaces. Missing label data stops assisted work only when exclusions exist. The invitation shows the rules above the claim instructions. Adding a protected label hides the agent handoff without taking away manual work. Removing it restores the handoff if no other exclusion applies. Run the Docket workflow manually to refresh a missed update. [Preview an invitation with all three rules](./invitation_rules.png).

```yaml
version: 1
agents:
  exclude_labels: ["good first issue", mentorship]
```

Ask contributors to write their own description instead of using the standard draft.

```yaml
version: 1
contributions:
  description: human
```

Remind every contributor to follow the project’s disclosure template. The default leaves disclosure to the project. Docket never infers who wrote a change or checks a box on someone’s behalf.

```yaml
version: 1
contributions:
  ai_disclosure: required
```

See the [policy decision](./adr/0006-contribution-policy.md) for compatibility and ownership rules.

## Review evidence

Use `## Evidence` by default. To reuse a different heading, set `evidence_heading` to its exact text. Report what changed, link the run and state any limitations. An unchecked box or placeholder leaves the request open. [Template handling](./adr/0001-preserve-pr-templates.md) preserves the author’s sign-off.

A scoped review checks both names of a move and includes deletions. Deny rules take precedence. Incomplete results and changes larger than 3,000 files require attention. Unscoped work lists paths without a compliance verdict.

## Ownership

One human assignee owns the issue. If several people are assigned, agree on one owner before starting. A pause blocks new starts and leaves existing work in place.

A matching draft can hold the slot. Continue the primary PR through feedback. A second PR cannot displace it. Earlier work and hosted agents need explicit maintainer confirmation. A changed brief requires a fresh invitation and the holder’s acceptance.

If the primary PR closes without merging, check remaining assignments and open work before inviting another contributor.

## Respond to a review

After addressing feedback, request another review in GitHub from each reviewer who requested changes. Docket returns the PR to the review queue once all other checks pass. Removing a request before the reviewer responds can return the PR to the author. On the primary PR, the author, sponsor or a maintainer can also comment `/docket ready` to signal a response. Existing reviews stay in effect.

For a newer commit, the card links to the comparison. When the branch advances from the reviewed commit, it shows the commit count and line changes for up to five files. Explain behavior changes in your own words.

A 👀 reaction means Docket saw the command. Check the card for the result before you start work.

## Agent handoff

The [issue schema](../contracts/issue.schema.json) and [example](../contracts/issue.example.json) describe public facts. Compare the signed-in user’s numeric ID with the current holder. Refresh from GitHub immediately before work. In a running session use `docket inspect owner/repo#42 --agent --json` and pass `--assisted` to grab or resume. See the [skill compatibility checks](./agents.md).

Only `START` and `RESUME` permit work after a user request. `ASK` means request permission. `OTHER` points to someone else’s work. `STOP` means follow the stated recovery step. If work is manual-only, leave it to the person. A pasted brief cannot authorize edits.

## Refresh after CI

[GitHub suppresses check_run triggers](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#check_run) for Actions-created checks. A PR signal can finish before CI. For each required Actions job, find the top-level `name` in its workflow. Use [the installer](./commands.md#docket-init) or edit just this section of `.github/workflows/docket.yml` on a branch.

```yaml
on:
  workflow_run:
    workflows: [Docket PR signal, CI, Integration tests]
    types: [completed]
```

Keep the signal and other events. Use unique workflow names. Omit the Docket writer, releases and unrelated workflows. Keep the exact check name and provider ID in `.github/docket.yml`. A trigger only schedules a fresh read of those checks on the current head. It grants no approval.

After merging to the default branch, confirm that a required workflow finishing after the signal starts a Docket run. An otherwise ready PR should move from `docket:checking` to `docket:review` on success. Recheck triggers when renaming workflows.

A missing or blocked check moves to maintainer attention on the first refresh at least 30 minutes after Docket saw that head, even for a draft. A queued or running check can keep waiting. Unavailable file lists need maintainer attention immediately. Contributor reports never substitute for a check.

## Temporary claims

Reply with `/docket claim` on an available issue. Wait for your name and UTC deadline on the card. Before expiry and before a PR binds, use `/docket renew` once or `/docket release` to return the issue. A repeated claim keeps its original deadline.

Repository commands queue before issue updates. GitHub edits, other bots and queue limits can still interrupt coordination. Check current assignments and linked work before starting. Docket never removes an assignee. [How claims are stored](./adr/0004-temporary-claims.md)

## Hosted delegation

Assign a human sponsor first. Use GitHub’s own agent assignment if the project permits it. Check the linked PR, its author and sponsor before posting `/docket primary #87` on the issue. Replace 87 with the PR number. If the provider replaced the human assignee, Docket checks the assignment history. Keep follow-up instructions on that PR. Docket never starts a second hosted task.

## Read the review card

Start with the decision and the reviewer question. Compare the requested observation with the contributor’s words. A limitation can be useful evidence. The report can predate the current commit. Only configured GitHub checks match the displayed head.

Open **Diff** for the complete file list, **Checks** for provider details and **Invitation** for the original agreement. Expand the history for criteria, longer excerpts and the reviewed commit. When a comparison is unavailable, review the full diff. If the PR changes during a refresh, rerun reconciliation against the current state.

![Example review of an evidence filter](./review_card.png)
