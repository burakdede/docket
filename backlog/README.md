# docket v1.0 — Spec-Driven Engineering Backlog

This backlog translates [docket_v1_0_technical_architecture_implementation_specification.md](../docket_v1_0_technical_architecture_implementation_specification.md) into a sequenced, ready-to-execute set of 16 atomic tasks across 4 phases (mapping to Epics 1–3 plus foundational setup and end-to-end verification).

## Execution Sequence & Dependency Graph

```mermaid
flowchart TD
  T001["T-001: Package, TSConfig & Layout"] --> T002["T-002: Toolchain Baseline"]
  T002 --> T003["T-003: Gate Schema & Loader"]
  T002 --> T011["T-011: GitHub Lease Client"]

  T003 --> T004["T-004: Diff Inspector & Policy"]
  T003 --> T006["T-006: Gates & Constitution Templates"]
  T003 --> T013["T-013: Prompt Compiler & Agent Runner"]

  T004 --> T005["T-005: Verification Runner"]
  T005 --> T012["T-012: Mirror, Worktree & Trailer"]

  T006 --> T007["T-007: docket-lease.yml Template"]
  T006 --> T008["T-008: docket-verify.yml Template"]
  T007 --> T009["T-009: docket-label.yml Template"]
  T008 --> T009
  T007 --> T010["T-010: Workflow Validation Tests"]
  T008 --> T010
  T009 --> T010

  T005 --> T014["T-014: CLI (doctor, init, verify, clean)"]
  T006 --> T014
  T012 --> T014

  T011 --> T015["T-015: CLI (grab & release)"]
  T012 --> T015
  T013 --> T015
  T014 --> T015

  T010 --> T016["T-016: E2E Build & Package Verification"]
  T015 --> T016
```

## Task Index

| ID | Title | Phase / Epic | Depends On | Spec Ref | Status | File |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **T-001** | Initialize Package Manifest, TypeScript Config & Repository Layout | Phase 0: Foundation | — | §2, §5, §5.1–5.2 | `todo` | [T-001-package-and-tsconfig.md](./tasks/T-001-package-and-tsconfig.md) |
| **T-002** | Verify Build & Test Toolchain Baseline | Phase 0: Foundation | `T-001` | §2, §5.1 | `todo` | [T-002-toolchain-baseline.md](./tasks/T-002-toolchain-baseline.md) |
| **T-003** | Implement Gate Config Zod Schema & Base-Ref Loader | Phase 1: Gate Engine (Epic 1 / 1.1) | `T-002` | §4.1, §6.1, §8 | `todo` | [T-003-gate-schema-loader.md](./tasks/T-003-gate-schema-loader.md) |
| **T-004** | Implement Hardened Git Diff Inspector & Policy Evaluator | Phase 1: Gate Engine (Epic 1 / 1.2) | `T-003` | §3 (#7), §6.2, §8 | `todo` | [T-004-diff-inspector-policy.md](./tasks/T-004-diff-inspector-policy.md) |
| **T-005** | Implement Sequential Verification Runner & GateReport Generator | Phase 1: Gate Engine (Epic 1 / 1.3) | `T-004` | §6.3, §8 | `todo` | [T-005-verification-runner.md](./tasks/T-005-verification-runner.md) |
| **T-006** | Create Canonical `gates.yml` & Constitution Templates | Phase 2: Governance Pipeline (Epic 2) | `T-003` | §4.1, §5, §6.7 | `todo` | [T-006-gates-constitution-templates.md](./tasks/T-006-gates-constitution-templates.md) |
| **T-007** | Implement Atomic Issue Lease Workflow Template (`docket-lease.yml`) | Phase 2: Governance Pipeline (Epic 2 / 2.1) | `T-006` | §3 (#1), §4.2, §7.1, §8 | `todo` | [T-007-workflow-lease-template.md](./tasks/T-007-workflow-lease-template.md) |
| **T-008** | Implement Fork-Safe Verification Workflow Template (`docket-verify.yml`) | Phase 2: Governance Pipeline (Epic 2 / 2.2) | `T-006` | §3 (#2, #4, #8), §7.2, §8 | `todo` | [T-008-workflow-verify-template.md](./tasks/T-008-workflow-verify-template.md) |
| **T-009** | Implement Trusted Governance & Drive-By Enforcer Template (`docket-label.yml`) | Phase 2: Governance Pipeline (Epic 2 / 2.2) | `T-007`, `T-008` | §3 (#1–7), §7.3, §8 | `todo` | [T-009-workflow-label-template.md](./tasks/T-009-workflow-label-template.md) |
| **T-010** | Add Workflow Validation & Governance Logic Tests | Phase 2: Governance Pipeline (Epic 2) | `T-007`, `T-008`, `T-009` | §7.1–7.3, §8 | `todo` | [T-010-workflow-validation-tests.md](./tasks/T-010-workflow-validation-tests.md) |
| **T-011** | Implement Bot-Verified GitHub Lease Client | Phase 3: Workspace & Agent (Epic 3 / 3.1) | `T-002` | §3 (#1), §4.2, §6.4, §8 | `todo` | [T-011-github-lease-client.md](./tasks/T-011-github-lease-client.md) |
| **T-012** | Implement Bare Mirror, Worktree & Disclosure Trailer Manager | Phase 3: Workspace & Agent (Epic 3 / 3.2) | `T-005` | §1 (#4), §6.5, §8 | `todo` | [T-012-git-worktree-manager.md](./tasks/T-012-git-worktree-manager.md) |
| **T-013** | Implement Prompt Compiler & Sandboxed Agent Runner | Phase 3: Workspace & Agent (Epic 3 / 3.3) | `T-003` | §3 (#9), §6.6, §8 | `todo` | [T-013-agent-prompt-and-runner.md](./tasks/T-013-agent-prompt-and-runner.md) |
| **T-014** | Implement `doctor`, `init`, `verify`, and `clean` CLI Commands | Phase 4: CLI & E2E (Epic 1 & 3) | `T-005`, `T-006`, `T-012` | §6.7, §8 | `todo` | [T-014-cli-core-commands.md](./tasks/T-014-cli-core-commands.md) |
| **T-015** | Implement `grab` and `release` CLI Commands with 2x Retry & `[y/N]` Checkpoint | Phase 4: CLI & E2E (Epic 3 / 3.3) | `T-011`, `T-012`, `T-013`, `T-014` | §1 (#4), §3, §6.7, §8 | `todo` | [T-015-cli-grab-and-release.md](./tasks/T-015-cli-grab-and-release.md) |
| **T-016** | End-to-End Build, Package & Smoke Verification | Phase 4: CLI & E2E | `T-010`, `T-015` | §2, §5, §6.7, §8 | `todo` | [T-016-e2e-build-and-smoke.md](./tasks/T-016-e2e-build-and-smoke.md) |

## How to Execute This Backlog

1. **Pick the next unblocked task:** Consult [backlog.json](./backlog.json) or the table above for a task with `"status": "todo"` whose `depends_on` tasks are all `"done"`.
2. **Read the task file:** Each file in `backlog/tasks/` is self-contained with exact target file paths, spec invariants, implementation details, acceptance criteria, and verification commands.
3. **Implement & verify:** Write the implementation and unit tests, then run every command in the task's **Verification Steps** section.
4. **Update status:** Mark the task `"done"` in both `backlog/backlog.json` and the task file's metadata header before moving to dependent tasks.
