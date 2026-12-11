# Contributing to docket

Thank you for contributing to `docket`.

## Development Setup

Requires **Node.js `>= 24.0.0`**.

```bash
npm install
npm run typecheck
npm run build
npm test
```

## Project Structure

- [`src/gate/`](./src/gate/) — Zod schema, hardened git diff inspector, and sequential verification runner
- [`src/github/`](./src/github/) — Bot-verified GitHub issue lease client (`user.id === 41898282`)
- [`src/git/`](./src/git/) — Bare mirror cache (`~/.docket/mirrors`), isolated worktrees, and PR submission
- [`src/agent/`](./src/agent/) — Prompt compiler (`<untrusted_issue_spec>`) and `claude`/`codex` adapters
- [`src/ui/`](./src/ui/) — TTY-aware terminal styling, spinner, and shell completion generators
- [`templates/`](./templates/) — Canonical `gates.yml`, `constitution.md`, and GitHub Actions workflows
- [`tests/`](./tests/) — Unit, workflow, CLI, and E2E tests (`node:test`)

## Guidelines

- Keep production dependencies strictly limited to the audited core (`commander`, `picomatch`, `yaml`, `zod`).
- Shell out to `git` and `gh` using argument arrays (`execFileSync` / `spawnSync`), never string interpolation.
- Ensure `npm run typecheck`, `npm run build`, and `npm test` pass before opening a pull request.
