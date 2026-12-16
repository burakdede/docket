# Use Docket in Codex or Claude Code

Check the invitation and project rules before sharing work with a client. For manual-only issues, follow the [contributor guide](./contributors.md) yourself. The v0.2.0 skill requires `inspect --agent`, `grab --assisted` and `resume --assisted`. Check command help first. Use CLI 0.2.0 with the skill revisions below. Restart existing sessions after upgrading.

Already in a coding session? Paste the GitHub issue URL or copy **Continue in Codex or Claude Code** from the issue card.

> Check whether I can work on this issue. Show me the scope, owner, linked PR and evidence requested. Wait for approval before claiming or editing.

The agent needs live GitHub access to check ownership. Without it, ask for a plan and confirm the invitation on GitHub yourself. A copied brief can go stale.

## Install the optional skills

Use [GitHub CLI](https://cli.github.com/) with `gh skill` support. Review the [contributor](../skills/docket/SKILL.md) and [maintainer](../skills/docket-maintainer/SKILL.md) skills. Run the command for your client from the repository root.

```sh
# Codex
gh skill install burakdede/docket --all --agent codex --scope project --pin fce54f0876a0392e580eae51ebbf050b28493a60

# Claude Code
gh skill install burakdede/docket --all --agent claude-code --scope project --pin fce54f0876a0392e580eae51ebbf050b28493a60
```

Project installs write files into the checkout. Use `--scope user` for personal use across projects. Start a new session and choose a role.

| Client | Prepare or review work | Contribute | Project directory |
|---|---|---|---|
| [Codex](https://developers.openai.com/codex/skills/) | `$docket-maintainer` | `$docket` | `.agents/skills/` |
| [Claude Code](https://code.claude.com/docs/en/skills) | `/docket-maintainer` | `/docket` | `.claude/skills/` |

These shortcuts run inside your client. Post invitation and claim comments on GitHub.

## Maintain a project

> Inspect #421, the retry code and its tests. Check for existing work. Draft an invitation that preserves retry limits and asks for a fake-clock test. Leave it for me to post.

Review the proposed boundaries before posting. When a PR arrives, ask the maintainer skill to compare the diff and current checks with the invitation. It should distinguish reported behavior from facts you can verify.

Where the project permits a hosted GitHub agent, assign a human sponsor first. Delegate once through GitHub. Verify the resulting PR, author and sponsor before posting `/docket primary #87` on the issue. Keep feedback on that PR.

## Contribute a fix

> Find up to three available issues with a reproducible failure. Recommend one and wait for me to choose.

Approve one issue. Wait for confirmed ownership before editing. Ask the agent to reproduce the failure, make a focused change and show the patch, observations and remaining uncertainty. After review, ask it to resume the same PR and show what changed since the review.

## Start a client from the terminal

The optional [CLI](./commands.md) launches a new process. Run `docket doctor` to check installed capabilities. Review the repository first. Each invocation needs explicit trust and can consume your account quota. For a small task, stay in your current session to avoid loading the project context again.

```sh
docket grab owner/repo#42 --agent codex --trust-project --no-retry
# After a reviewer requests changes
docket resume owner/repo#42 --agent codex --trust-project --no-retry
```

`--no-retry` stops Docket from launching the agent again after a failed check. One launch can still involve several model requests. For Claude Code, use `--agent claude` and optionally set `--max-turns 4`. Neither option caps tokens.

Check [tested versions and limitations](./release.md#client-compatibility) first. If a client stops, inspect `git status`, `git diff` and new files in the workspace. Continue manually with the saved brief.

For a new PR, [review the evidence](./commands.md#confirm-an-agents-evidence) in `docket submit`. Press **E** to confirm the observation and **S** to publish. After feedback, update the existing PR.
