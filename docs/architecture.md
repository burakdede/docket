# Architecture & Security Trust Planes

`docket` splits execution across three trust planes so untrusted fork pull requests can never weaken gate policies or abuse maintainer repository tokens.

```text
Plane 1 (Contributor Workstation)
  docket grab -> fast-fail check -> /claim -> bare mirror + git worktree
  -> <untrusted_issue_spec> prompt -> local gates (2x retry) -> [y/N] -> PR

Plane 2 (Untrusted PR CI: docket-verify.yml)
  pull_request -> persist-credentials: false -> manifest/workflow guard
  -> base-ref .specify/gates.yml commands -> test-receipt.json artifact

Plane 3 (Trusted Default-Branch Governance: docket-label.yml)
  workflow_run -> SHA pinning (pr.head.sha === receipt.head_sha === workflow_run.head_sha)
  -> pulls.listFiles -> 1-issue atomicity + bot lease check -> ready-to-merge
```

## Core Security Invariants

1. **Immutable Bot Identity:** Sticky issue state comments (`<!-- docket:state ... -->`) are trusted only when authored by `github-actions[bot]` (`user.id === 41898282`).
2. **Base-Branch Policy Authority:** Both [`src/gate/schema.ts`](../src/gate/schema.ts) (`fromGitRef`) and the CI workflows load `.specify/gates.yml` strictly from the target base branch.
3. **SHA & PR Binding:** [`docket-verify.yml`](../templates/docket-verify.yml) binds `test-receipt.json` to `pr_number` and `head_sha`; [`docket-label.yml`](../templates/docket-label.yml) verifies all three SHAs match before labeling.
4. **Tamper-Resistant Diff Inspection:** [`src/gate/diff.ts`](../src/gate/diff.ts) disables rename detection (`--no-renames`), blocks symlinks (`120000`), submodules (`160000`), binary blobs, and minified dumps (`max_bytes_added`).
5. **Prompt Injection Isolation:** [`src/agent/adapters.ts`](../src/agent/adapters.ts) wraps issue titles and bodies in `<untrusted_issue_spec>` delimiters and constrains `claude` with an explicit `--allowedTools` allowlist and `--max-turns` cap.

See [`.specify/gates.yml` Configuration](./configuration.md) for all enforceable policy knobs.
