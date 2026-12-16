# Try Docket on one issue

Start after the [two-account drill](./release.md#two-account-drill). Choose the short trial to learn where people get stuck. If you also want to measure time saved, [record a baseline](#phase-b-effectiveness) before installing Docket in that project.

## Phase A. Usability

Invite three to five willing maintainers of active public projects to try one to three issues each over 7–14 days. Skip the spreadsheet. For a high-volume repository, [measure workflow load](https://github.com/burakdede/docket/issues/92) before installing.

1. [Install the workflows](./maintainers.md#install) using the guide. Note where you needed help.
2. Pick a small bug with a result you can check. [Invite a fix](./maintainers.md#first-invitation) with `/docket open self`.
3. Let a volunteer claim it and open a PR. Ask which step, if any, needed an explanation.
4. Use the review card to find the requested result, the author’s report and current CI. What did you still need to look up?
5. Would you use Docket on the next issue? Share one helpful detail and one point of friction. If you decide to stop, [hand off active work](./rollback.md).

If nobody claims the issue or a PR stalls, say where the work stopped. Collect brief feedback with consent. Keep a stated intention separate from a maintainer opening another invitation without prompting. This trial cannot establish a productivity gain.

## Phase B. Effectiveness

Can maintainers accept more external fixes per active hour without shifting work onto contributors? Record the baseline before installing Docket. The example below is synthetic. No projects or outcomes are implied.

### Before the first attempt

Obtain agreement from three independent public projects. Write down each subsystem, stable reviewer group, assignment rules, CI requirements, merge criteria, complexity bands and the same follow-up interval for both cohorts. Agree who has access to the private log and when to delete it.

Include every reproducible bug in the subsystem open to an outside fix, beginning when it first meets that rule. Include attempts that bypass Docket, stalls, withdrawals and competing PRs. Track evidence-only requests separately. Freeze eligibility before seeing outcomes.

Use four weeks of intake before adoption and four after. Follow each issue for the agreed interval from entry. Close the baseline window before changing the workflow. Attribute later work to the intake cohort and mark unresolved work pending at cutoff. Aim for 30 resolved invitations across projects.

### Keep a private ledger

Copy the [empty CSV](./pilot_log.csv) outside the checkout. Use project-local codes for issues, attempts and reviewers. Keep only the fields listed. Omit names, contributor profiles, source, prompts, links and guesses about AI use. Publish only aggregate results.

- Enter setup once per project. Charge it to the adoption cohort.
- Add an attempt row for each eligible PR or attempt without a PR. Record its route, complexity, outcome and first-time status. Use a unique attempt code within the issue. Record the issue's total elapsed hours once. A competing PR gets its own row.
- Record each person's active minutes by activity. Use additional time rows with the same keys for additional reviewers. Charge shared triage and brief writing once. Count time on unsuccessful work. Use zero for measured inactivity and blank for unknown. Mark incomplete logs explicitly.
- Count a policy miss once per PR if the first human review asks for a missing requirement that was stated before work began. Leave it unknown when that review is unavailable. Record corrections, extra commands, abandoned claims, false blocks and regressions once per attempt.
- Record comparison attempts, inconclusive outcomes and extra contributor minutes separately. Keep contributor time out of maintainer hours.

### Check the totals

The [synthetic example](./pilot_example.csv) has three eligible issues and four PRs. Two PRs compete for one accepted fix. The bypass counts. One pending PR lacks a time log and review. Across reviewers, 60 known active minutes include setup and the rejected attempt. Two fixes were accepted. One of three reviewed PRs had a miss. Report all four eligible PRs and one unknown alongside that fraction. The missing log prevents a reliable throughput estimate.

Sum all active minutes first, divide by 60, then divide distinct accepted fixes by those hours. Show hours, fixes, pending work, missing logs and eligible PRs by project and cohort, plus a pooled result and comparable workload groups. Never average project rates. When hours are missing or zero, report uncertainty. A zero baseline rate cannot support a percentage change.

Eight fixes in ten hours versus ten in ten hours gives 25% higher throughput and 20% fewer minutes per fix. Both cohorts took ten hours. Claim a total time saving only when comparable work took fewer hours.

### Decide whether to expand

Require at least 25% higher throughput overall and improvement in at least two projects. Require a lower first-review miss rate, median setup under five minutes and median brief preparation under one minute. Require zero unauthorized actions. Look for unprompted repeat invitations in at least two of the three projects and ask why they continued. Assess comparisons separately.

Investigate every false denial. Check first-time participation, accepted volume, contributor burden and regressions. Stop expansion on data loss, unauthorized changes or repeated routing errors. Use the [handoff guide](./rollback.md) for withdrawal. Narrow the trial and repeat it for mixed results. Sparse or dissimilar cohorts cannot establish a benefit. A before-and-after comparison alone cannot establish cause.
