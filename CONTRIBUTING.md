# Contributing to docket

Thank you for contributing to `docket`. This project is licensed under the [MIT License](./LICENSE).

## Prerequisites

- **Node.js `>= 24.0.0`**
- **Git**

## Local Development

```bash
npm install
npm run typecheck
npm run build
npm run test:coverage
```

Pull requests are gated in CI by `typecheck`, `build`, `npm run test:coverage` (**>= 95% line and function coverage**), and `npm pack --dry-run`.

## Project Architecture

- [`src/gate/`](./src/gate/) — Zod schema, hardened git diff inspector, and sequential verification runner
- [`src/github/`](./src/github/) — Bot-verified GitHub issue lease client (`user.id === 41898282`)
- [`src/git/`](./src/git/) — Bare mirror cache (`~/.docket/mirrors`), isolated worktrees, and PR submission
- [`src/agent/`](./src/agent/) — Prompt compiler (`<untrusted_issue_spec>`) and `claude`/`codex` adapters
- [`src/ui/`](./src/ui/) — TTY-aware terminal styling, spinner, and shell completion generators
- [`templates/`](./templates/) — Canonical `gates.yml`, `constitution.md`, and GitHub Actions workflows
- [`tests/`](./tests/) — Unit, integration, workflow, CLI, and E2E tests (`node:test`)

## Engineering Standards

1. **Zero extra runtime dependencies:** Only `commander`, `picomatch`, `yaml`, and `zod` are permitted in `dependencies`.
2. **Command-injection safety:** Shell out to `git` and `gh` using argument arrays (`execFileSync` / `spawnSync`), never string interpolation.
3. **Test & coverage discipline:** Cover both happy paths and security/edge cases; keep line and function coverage above 95%.
4. **Documentation:** Update [`docs/`](./docs/) and [`README.md`](./README.md) when adding flags, commands, or config options.
