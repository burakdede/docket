# Optional local checks

Use `docket init --local` to add `.specify/gates.yml` alongside the workflows. Review the [example](../templates/gates.yml) and keep only commands the project needs. A repository can use Docket without this file.

```yaml
version: 1
verification:
  commands:
    - npm ci --ignore-scripts
    - npm test
  require_tests_modified: false
constraints:
  allowed_paths: ["src/**", "tests/**"]
  forbidden_paths: ["src/generated/**"]
```

Commands run in order in a clean checkout. Include any required setup. Each execution requires [explicit project trust](./architecture.md#project-commands). A zero exit code says nothing about assertion quality.

Forbidden paths take precedence. Docket inspects both names of a move, including hidden files. Review [limits and file types](../src/gate/schema.ts) before enabling local checks. Existing lease, setup and disclosure keys are accepted for older configurations and have no effect on GitHub ownership or publication.

Configure shared scopes and existing CI in [repository settings](./invitations.md#optional-repository-settings).
