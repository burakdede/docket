# Develop Docket

Use Node.js 24 and Git. From the repository root, run the same checks as CI.

```sh
npm ci --ignore-scripts
npm run typecheck
npm run test:coverage
npm pack --dry-run
```

The coverage command builds the CLI and runs unit, integration and end-to-end tests. CI requires at least 95% line and function coverage on Linux and macOS.

Reproduce a bug with a failing test. Use a disposable repository for Git behavior and a fixture for GitHub responses. Verify the installed executable when changing packaging.

Keep policy decisions in [core](./src/core/), Git operations in [git](./src/git/) and GitHub calls in [github](./src/github/). Pass arguments as arrays. Review the [trust boundaries](./docs/architecture.md) before changing command execution.

Explain the problem and how you verified the change in your PR. Update the [user guide](./README.md) or relevant reference when behavior changes.

The [Action entry point](./src/action/index.ts) runs without checking out a pull request. After editing it or its dependencies, run `npm run build:action` and commit the regenerated bundle. CI checks the bundle against its source.
