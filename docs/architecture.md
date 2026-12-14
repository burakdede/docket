# Trust boundaries

## Local files

[Snapshot capture](../src/git/candidate.ts) seeds a temporary index from HEAD and adds nonignored files except Docket scratch data. The latest candidate remains reachable through a worktree-local Git ref. Keep secrets out of the candidate. A Git object can survive after you delete a file.

[Diff inspection](../src/gate/diff.ts) compares the merge base with the candidate. A move counts as deletion and addition so both paths and modes are checked.

## Project commands

[Verification](../src/gate/runner.ts) reads policy from the candidate or the specified base. Each run needs explicit trust to execute commands. A disposable checkout and temporary home reduce accidental changes. Scripts can still access local files and the network with your permissions.

Do not run agent or project commands on an untrusted checkout. Review command output before sharing it. A local report is a contributor statement. Check the current commit and CI independently.

## GitHub

Read current assignments and linked work in GitHub. Issue text, agent output, a label or a downloaded receipt cannot authorize a change. The legacy lease workflows are unsuitable for new installations.
