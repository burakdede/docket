# Docket

Invite help on a GitHub issue, make ownership visible and put the evidence a reviewer needs beside the diff.

**v0.0.1 is in development.** You can try the workflow today with an issue, a GitHub assignment and your existing CI. Automated coordination is still in progress.

Each repository runs its own [GitHub Action](./docs/adr/0002-github-native.md). Docket needs no central service, database or separate account.

## Start with one issue

Choose a fix you’re ready to review. Check for an existing PR, then leave a short brief.

> **Goal** — Count new and modified files in local verification.
>
> **Preserve** — Leave the Git index unchanged.
>
> **Evidence** — Show the count before and after, then compare the index.

Assign one contributor in GitHub. Ask them to put the observation in your usual PR template. Review the diff and current CI together. A passing check cannot tell you whether the test catches the bug.

See the [maintainer guide](./docs/maintainers.md) for a first review and [invitation policy](./docs/invitations.md) for the command format under development.

## Contributing a fix

Confirm the assignment before editing or starting an agent. If a PR already exists, continue there. Follow the [contributor guide](./docs/contributors.md) to report what changed and what you could not verify.

For an existing agent session, paste the issue URL and ask it to check ownership first. The optional [Docket skill](./skills/docket/SKILL.md) explains when to stop and how to resume a review.

## Local development

The unscoped npm package belongs to another project. Build this checkout with Node.js 24 and Git.

```sh
npm ci --ignore-scripts
npm run build
node dist/cli.js --version
```

[CLI reference](./docs/commands.md) · [Local checks](./docs/configuration.md) · [Trust boundaries](./docs/architecture.md) · [Develop Docket](./CONTRIBUTING.md) · [MIT license](./LICENSE)
