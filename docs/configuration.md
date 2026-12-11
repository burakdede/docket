# Configuration Reference (`.specify/gates.yml`)

`docket` reads its policy contract from `.specify/gates.yml` (validated by [`GateConfigSchema`](../src/gate/schema.ts)).

```yaml
version: 1

lease:
  duration_minutes: 120              # 15..480 minutes
  enforce_on_labeled_issues: true    # Require active lease for PRs closing agent-ready issues
  auto_close_unleased_prs: false     # Auto-close unleased drive-by PRs in CI

disclosure:
  append_trailer: true               # Appends `Assisted-by: <agent> via docket`

setup:
  install_command: "npm ci --ignore-scripts"

verification:
  commands:
    - "npm run typecheck"
    - "npm test"
  require_tests_modified: true
  test_patterns:
    - "**/*.test.*"
    - "**/*.spec.*"
    - "tests/**"
    - "__tests__/**"

constraints:
  max_files_changed: 8               # 1..100
  max_lines_added: 300               # 1..5000
  max_bytes_added: 32768             # 256..1048576
  allow_binary_files: false
  allow_symlinks: false
  allow_submodules: false
  allowed_paths:
    - "src/**"
    - "tests/**"
  forbidden_paths:                   # Evaluated before allowed_paths
    - ".github/**"
    - ".specify/**"
    - "package.json"
    - "package-lock.json"
    - "pnpm-lock.yaml"
    - "yarn.lock"
```

## Policy Precedence

- `forbidden_paths` is always evaluated **before** `allowed_paths`.
- Glob matching uses `picomatch` with `{ dot: true }` so `.github/**` and `.specify/**` are matched consistently across macOS, Linux, and Windows.
- When `require_tests_modified` is `true`, at least one changed file must match `test_patterns`.

See [Architecture & Security Trust Planes](./architecture.md) for how `.specify/gates.yml` is enforced in CI.
