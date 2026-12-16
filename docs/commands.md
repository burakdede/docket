# CLI Command Reference

All commands support `--help` and respect `NO_COLOR` / non-TTY environments.

When using `--json`, read the exit status and the single JSON object together. Invalid arguments return exit 2. If GitHub or the workspace is unavailable, exit 5 means stop and refresh before retrying.

## `docket inspect` and `docket list`

![The CLI lists an available issue, shows how to claim it, then directs the owner of another issue back to PR #3.](./invitation.gif)

[Terminal recording](./invitation.cast) · [Install the CLI](./maintainers.md#install)

From a Docket checkout, run `asciinema play docs/invitation.cast` to pause or step through the demo. Try the same read-only commands with an authenticated GitHub CLI. They never claim an issue.

```sh
docket list burakdede/docket --state available
docket inspect burakdede/docket#41
docket inspect burakdede/docket-demo#1
```

At recording time, [#41](https://github.com/burakdede/docket/issues/41) was available for a claim. [Demo #1](https://github.com/burakdede/docket-demo/issues/1) already had an owner and [PR #3](https://github.com/burakdede/docket-demo/pull/3). The owner saw `docket resume`. Other contributors should coordinate with the owner. Your next step depends on your account and the current invitation.

For an existing coding session, check that `docket inspect --help` lists `--agent`. Upgrade to v0.2.0 or later if missing. Run `docket inspect owner/repo#42 --agent --json` before assisted work. This reads policy without claiming the issue or launching another client. Read the returned action even on exit 0. A protected label or unavailable label data under a restriction returns `STOP` with an issue link. Plain inspect checks the manual path.

Docket rechecks managed agent work before launch, retries, verification and submission. A new restriction leaves files and ownership intact. Stop assisted work, check the invitation, and release the claim if you cannot continue. A running external process can finish its current call before the next check.

In a terminal, `inspect` shows the owner, brief and next step. Piping it produces Markdown. Use `--json` for automation or `--format terminal` to keep the terminal layout.

```sh
docket list owner/repo --state available
docket inspect owner/repo#42 --json
docket inspect owner/repo#42 --format markdown
```

List reads issues with Docket status labels. It shows the project’s labels and whether to claim work or wait for selection. Use `--state available --label bug --limit 3 --json` for a shortlist. A limited availability search starts with the `docket:available` label and rechecks each match. Omit the limit to check all invitations, including recently expired claims whose labels have yet to refresh. Listing never claims an issue. Inspect refreshes the issue, human instructions, author permissions, assignments and closing links. Read the [action meanings](./invitations.md#agent-handoff) before delegating. An unavailable GitHub read stops work with exit 5.

## `docket preview`

Run `docket preview owner/repo` with an authenticated GitHub CLI before adding the workflow. It reads the 50 newest public PRs, including drafts. Change the sample with `--limit` or inspect links, dates, authors, assignments and CI metadata with `--json`.

Open the linked issues to check overlapping work. A different assignee today cannot tell you who had permission when the PR opened. Incomplete links or assignment lists appear as gaps. Preview writes nothing to GitHub and sends no data to Docket.

## `docket doctor`

Checks Git, GitHub authentication and the installed Codex and Claude Code command flags. This sends no model prompt. Check the client’s sign-in and permissions separately. Exits `1` if Git or authenticated GitHub CLI access is missing. Coding agents are optional.

## `docket init`

Run `docket init --dry-run` at the repository root to inventory workflow changes. Run `docket init` to prepare [the two workflows](./maintainers.md#install). For required GitHub Actions jobs, preview `docket init --dry-run --ci-workflow "CI" "Integration tests"` with your own workflow names, then remove `--dry-run` to install. The old `--workflows` flag is deprecated.

The list includes named `pull_request` workflows. Select only the ones behind your configured checks. Docket cannot infer the parent workflow from a job name. For an existing writer, unnamed workflows or unsupported YAML, [review the trigger list manually](./invitations.md#refresh-after-ci).

Add `--local` for optional local checks in `.specify/gates.yml`. Review the detected commands before trusting a project. Existing configuration and instructions remain untouched.

## `docket verify`

```bash
docket verify --base origin/main
docket verify --base origin/main --trust-project --evidence "Count changed from 0 to 2"
```

Inspect the candidate before approving commands. Verification includes nonignored working files and preserves partial staging. The latest candidate stays in a private local Git ref. Keep secrets out of the working tree.

- Use `--trust-base-config` to read policy from the base commit. This flag alone never runs commands.
- Use `--trust-project` each time you approve the project and its commands. They run in a fresh shallow checkout with a temporary home and a minimal environment. This is no sandbox. Commands still have your operating system permissions. Include dependency setup in approved commands when needed.
- Use `--json` for one report or `--output <path>` to save it outside the candidate. Keep sensitive data out of output and evidence.

Exit 4 means a policy or command failed. Exit 6 means commands await approval. Without configured tests, inspect the unchecked list before drawing conclusions.

## `docket grab`

Run `docket grab owner/repo#42` to check ownership. For available work, Docket requests a claim once and checks GitHub up to six times over a minute, plus network time. It prepares the workspace as soon as ownership is confirmed. An existing assignment skips the wait. If a PR already exists, continue there.

Use `--no-wait` to return immediately after requesting the claim. If exit 5 reports a pending claim, check `docket inspect owner/repo#42`. Wait for `START` before running grab again.

Already in an agent session? Use `docket grab owner/repo#42 --assisted` or `docket resume owner/repo#42 --assisted`. This records assistance locally so later checks still apply after reopening. It starts no client and grants no trust to run project commands. Use `--assisted` and `--agent` separately. Recheck with `inspect --agent` before editing.

Add `--agent codex` or `--agent claude` with `--trust-project` only after reviewing the project. By default, Docket requests at most one correction for a failed verification command or a placeholder-only agent report. Add `--no-retry` to skip it on `grab` or `resume`. Review the patch yourself. Grab never pushes a branch or opens a PR.

## `docket resume`

Run `docket resume owner/repo#42` when you own the issue and wrote its primary PR from your fork. Docket shows the reviewed and current commits, changed paths, outstanding requests and latest replies in open threads. If comparison fails, use the full diff link. Check the commit beside earlier local evidence. PR text alone cannot establish freshness. Open the printed workspace. It starts at the exact PR commit and leaves your original checkout and staging area intact.

[See an example with an open change request](./resume_review.png).

To use a local agent after reviewing the project, run `docket resume owner/repo#42 --agent codex --trust-project`. Substitute `claude` for Claude Code. If the PR or local files differ, Docket stops. Check `git status` and compare your commits with the PR before continuing manually. Save any local work.

Run `docket verify` with updated evidence. Review and commit the changes yourself. Push to the **existing fork branch** shown by resume, update the PR evidence and request another review. The local branch name differs from the remote branch. For example, for `fork/fix-count`, run `git push fork HEAD:refs/heads/fix-count`. Docket blocks `submit` here to avoid a second PR.

The GitHub comment `/docket resume` has a different purpose. A maintainer uses it to reopen a paused invitation.

## `docket release`

Run `docket release owner/repo#42` before a PR binds. A pending release returns exit 5 until you can confirm it with inspect. Native assignments stay in GitHub. All local files stay in place.

## `docket clean`

Preview eligible worktrees under `~/.docket/workspaces` and confirm removal in a terminal. Set `DOCKET_HOME` to change the storage location.

Cleanup skips modified, untracked and ignored files, including local prompts. It also skips commits absent from the local upstream and fork tracking refs. Branches survive removal. Without a terminal, a pending confirmation exits with code 6.

## `docket completion`

```bash
docket completion <bash|zsh|fish>
```

Prints shell autocomplete script for subcommands, flags, and option values:

```bash
docket completion zsh >> ~/.zshrc
docket completion bash >> ~/.bashrc
docket completion fish > ~/.config/fish/completions/docket.fish
```

## Local agent results

Docket checks client capabilities before sending a task. Codex uses a workspace-write sandbox and a separate final answer file. Claude Code uses structured output with its existing tool permissions. A missing or malformed answer stops the run. Review the working tree even after an interruption. Reported checks are contributor statements.

## `docket submit`

[Review what changed](./draft_review.png), why it helps and what remains unchecked. The preview calls out new files, tests and workflow changes. Press **E** to see evidence with the original links. When the project requires disclosure, review the body with **P** and press **A** only if you already supplied it. Docket never checks a box for you. Quit to edit the draft if needed.

For a human-written description, interactive submission prepares a private temporary file with the closing link and project template. Edit it in your own editor. Include your reasoning outside the evidence section, the observation or specific limitation under the configured heading, and any required disclosure. Save before previewing. The file stays available for recovery. Remove it when finished.

To use your own complete UTF-8 body, keep it outside the checkout and pass it to both commands. Docket preserves the supplied text and line endings. JSON mode never starts an editor, creates a template file or publishes.

```sh
docket submit --body-file ../my-pr.md --json
docket submit --body-file ../my-pr.md
```

Include one closing reference such as `Fixes #42`. Keep the body at or below 64 KiB. If your body or patch changes during review, preview again and reverify any code edits.

In a workspace prepared with grab, run `docket verify --evidence "Observed 0 files before and 2 after"`. Add `--trust-project` for approved local commands. Verify again after any edit.

Use `docket submit --json` for the patch and proposed draft without publishing. For repositories with several PR templates, pass `--template` and the tracked path. Review the title, evidence, sign-off and disclosure. Interactive `docket submit` shows the file summary, local commands that passed, scope and disclosure. Press **D** for the diff, **P** for the PR body, or **Q** to leave without publishing. Only **S** approves pushing the verified commit to a separate fork and opening a draft. Docket rechecks the candidate and ownership before pushing. If the response is lost, retry the same submission. Docket checks for the exact fork branch and commit first.

### Confirm an agent’s evidence

After a successful `grab --agent` run, Docket drafts evidence from the agent’s observations and limitations. A command count is an execution note. It cannot satisfy the evidence request. A specific limitation can. Review the observation against the test. In `docket submit`, press **E** to confirm the evidence, then **S** to publish. Press **Q** to leave without sending anything.

If the observation is missing or wrong, run `docket verify --evidence "your observation"` with the actual result. Add `--trust-project` again to run project commands. Reverify after any edit. On a resumed PR, review and add the evidence to the existing PR yourself.
