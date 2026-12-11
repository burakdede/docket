#!/usr/bin/env node
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Command } from "commander";
import { runAllGates } from "./gate/runner.js";
import { cleanAllWorktrees } from "./git/worktree.js";
import { generateCompletionScript, SUPPORTED_SHELLS, type SupportedShell } from "./ui/completion.js";
import { failLine, formatBytes, okLine, ui } from "./ui/terminal.js";

function resolveTemplatesDir(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(here, "../templates"),
    resolve(here, "../../templates"),
  ];
  for (const dir of candidates) {
    if (existsSync(dir)) return dir;
  }
  return candidates[0] ?? resolve(here, "../templates");
}

/**
 * Detects repository ecosystem and scaffolds `.specify/gates.yml`,
 * `.specify/memory/constitution.md`, and optionally `.github/workflows/docket-*.yml`.
 */
export function initRepository(options: { cwd?: string; workflows?: boolean } = {}): {
  installCmd: string;
  verifyCmds: string[];
  copiedWorkflows: string[];
} {
  const cwd = options.cwd ?? process.cwd();
  let installCmd = "npm ci --ignore-scripts";
  const verifyCmds: string[] = [];
  let allowedPaths = ['"src/**"', '"tests/**"'];

  const pkgPath = join(cwd, "package.json");
  if (existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as {
      scripts?: Record<string, string>;
    };
    const scripts = pkg.scripts ?? {};
    if (scripts.typecheck) verifyCmds.push("npm run typecheck");
    if (scripts.lint) verifyCmds.push("npm run lint");
    if (scripts.test) verifyCmds.push("npm test");
    if (verifyCmds.length === 0) verifyCmds.push("npm test");
  } else if (existsSync(join(cwd, "pyproject.toml"))) {
    installCmd = "pip install -e .[dev]";
    verifyCmds.push("pytest");
  } else if (existsSync(join(cwd, "Cargo.toml"))) {
    installCmd = "cargo fetch";
    verifyCmds.push("cargo test");
  } else if (existsSync(join(cwd, "go.mod"))) {
    installCmd = "go mod download";
    verifyCmds.push("go test ./...");
    allowedPaths = ['"**/*.go"'];
  } else {
    verifyCmds.push("npm test");
  }

  mkdirSync(join(cwd, ".specify/memory"), { recursive: true });
  mkdirSync(join(cwd, ".github/workflows"), { recursive: true });

  const gatesYaml = `version: 1

lease:
  duration_minutes: 120
  enforce_on_labeled_issues: true
  auto_close_unleased_prs: false

disclosure:
  append_trailer: true

setup:
  install_command: "${installCmd}"

verification:
  commands:
${verifyCmds.map((c) => `    - "${c}"`).join("\n")}
  require_tests_modified: true
  test_patterns:
    - "**/*.test.*"
    - "**/*.spec.*"
    - "tests/**"
    - "__tests__/**"

constraints:
  max_files_changed: 8
  max_lines_added: 300
  max_bytes_added: 32768
  allow_binary_files: false
  allow_symlinks: false
  allow_submodules: false
  allowed_paths:
${allowedPaths.map((p) => `    - ${p}`).join("\n")}
  forbidden_paths:
    - ".github/**"
    - ".specify/**"
    - "package.json"
    - "package-lock.json"
    - "pnpm-lock.yaml"
    - "yarn.lock"
`;

  writeFileSync(join(cwd, ".specify/gates.yml"), gatesYaml, "utf8");

  const constitutionPath = join(cwd, ".specify/memory/constitution.md");
  if (!existsSync(constitutionPath)) {
    writeFileSync(
      constitutionPath,
      "# Repository Constitution\n\n- Keep diffs focused strictly on the issue specification.\n- Add unit tests covering normal behavior and edge cases.\n- Do not modify dependency manifests or CI workflows.\n",
      "utf8"
    );
  }

  const copiedWorkflows: string[] = [];
  if (options.workflows) {
    const templatesDir = resolveTemplatesDir();
    for (const file of ["docket-lease.yml", "docket-verify.yml", "docket-label.yml"]) {
      const src = join(templatesDir, file);
      if (existsSync(src)) {
        copyFileSync(src, join(cwd, ".github/workflows", file));
        copiedWorkflows.push(file);
      }
    }
  }

  return { installCmd, verifyCmds, copiedWorkflows };
}

export function createProgram(): Command {
  const program = new Command();

  program
    .name("docket")
    .description("Spec-first, lease-protected open-source contributions for AI coding agents")
    .version("1.0.0")
    .addHelpText(
      "after",
      `
Examples:
  $ docket doctor
  $ docket init --workflows
  $ docket verify --base origin/main
  $ docket grab https://github.com/owner/repo/issues/42 --agent claude
  $ docket completion zsh >> ~/.zshrc
`
    );

  program
    .command("doctor")
    .description("Verify git, gh CLI authentication, and local coding agent availability")
    .action(() => {
      const required = [
        { name: "Git", cmd: "git", args: ["--version"] },
        { name: "GitHub CLI auth", cmd: "gh", args: ["auth", "status"] },
      ];
      for (const check of required) {
        try {
          execFileSync(check.cmd, check.args, { stdio: "ignore" });
          okLine(check.name);
        } catch {
          failLine(check.name, `(${check.cmd} ${check.args.join(" ")})`);
          process.exitCode = 1;
        }
      }

      const agents = ["claude", "codex"].filter(
        (bin) => spawnSync(bin, ["--version"], { stdio: "ignore" }).status === 0
      );
      if (agents.length === 0) {
        failLine("Local coding agent", "(install 'claude' or 'codex' CLI)");
        process.exitCode = 1;
      } else {
        okLine(`Available agents: ${agents.join(", ")}`);
      }
    });

  program
    .command("init")
    .description("Scaffold .specify/gates.yml and .specify/memory/constitution.md in current repo")
    .option("--workflows", "Copy docket GitHub Actions workflow templates into .github/workflows", false)
    .action((opts: { workflows?: boolean }) => {
      const result = initRepository({ workflows: Boolean(opts.workflows) });
      okLine("Initialized .specify/gates.yml and .specify/memory/constitution.md");
      if (result.copiedWorkflows.length > 0) {
        okLine("Installed .github/workflows/", result.copiedWorkflows.join(", "));
      } else {
        console.log(
          ui.dim(
            "Next: Add docket-lease.yml, docket-verify.yml, and docket-label.yml to .github/workflows/ (or re-run with --workflows)."
          )
        );
      }
    });

  program
    .command("verify")
    .description("Run deterministic diff and test gates against a base git ref")
    .option("--base <ref>", "Base git ref to diff against", "origin/main")
    .option("--trust-base-config", "Load .specify/gates.yml from base git ref", false)
    .option("--output <path>", "Write JSON gate report to path")
    .option("--json", "Print JSON gate report to stdout", false)
    .action((opts: { base: string; trustBaseConfig?: boolean; output?: string; json?: boolean }) => {
      const report = runAllGates({
        baseRef: opts.base,
        trustBaseConfig: Boolean(opts.trustBaseConfig),
        outputJsonPath: opts.output,
      });

      if (opts.json) {
        console.log(JSON.stringify(report, null, 2));
        if (!report.passed) process.exit(1);
        return;
      }

      if (!report.passed) {
        console.error(ui.red("docket gate verification FAILED:"));
        for (const v of report.violations) {
          console.error(`  ${ui.red("-")} ${ui.bold(`[${v.rule}]`)} ${v.message}`);
        }
        process.exit(1);
      }

      console.log(
        `${ui.green("✔")} docket gate verification PASSED (${report.files_changed} files, +${report.lines_added} lines, ${formatBytes(report.bytes_added)}).`
      );
    });

  program
    .command("clean")
    .description("Remove all local cached worktrees in ~/.docket/workspaces")
    .action(() => {
      const count = cleanAllWorktrees();
      console.log(`Removed ${count} workspace(s).`);
    });

  program
    .command("completion <shell>")
    .description("Generate shell autocomplete script (bash | zsh | fish)")
    .action((shell: string) => {
      if (!SUPPORTED_SHELLS.includes(shell as SupportedShell)) {
        throw new Error(
          `Unsupported shell '${shell}'. Choose one of: ${SUPPORTED_SHELLS.join(", ")}.`
        );
      }
      process.stdout.write(generateCompletionScript(shell as SupportedShell));
    });

  return program;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  createProgram()
    .parseAsync()
    .catch((err: unknown) => {
      console.error(`${ui.red("Error:")} ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    });
}
