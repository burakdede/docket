#!/usr/bin/env node
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { stdin as input, stdout as output } from "node:process";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { Command } from "commander";
import { compileTaskPrompt, runAgent, type SupportedAgent } from "./agent/adapters.js";
import { runAllGates, type GateReport } from "./gate/runner.js";
import { loadGateConfig } from "./gate/schema.js";
import {
  cleanAllWorktrees,
  commitPushAndCreatePr,
  getDiffSummaryForReview,
  prepareIssueWorktree,
  removeIssueWorktree,
} from "./git/worktree.js";
import {
  acquireLease,
  getAuthenticatedUser,
  getDefaultBranch,
  parseIssueUrl,
  postReleaseComment,
} from "./github/lease.js";
import { generateCompletionScript, SUPPORTED_SHELLS, type SupportedShell } from "./ui/completion.js";
import { failLine, formatBytes, formatDiffStat, okLine, ui, withSpinner } from "./ui/terminal.js";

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

export interface InitOptions {
  cwd?: string;
  workflows?: boolean;
  installCmd?: string;
  verifyCmds?: string[];
  durationMinutes?: number;
}

/**
 * Detects repository ecosystem defaults for `.specify/gates.yml`.
 */
export function detectEcosystem(cwd: string = process.cwd()): {
  installCmd: string;
  verifyCmds: string[];
  allowedPaths: string[];
} {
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

  return { installCmd, verifyCmds, allowedPaths };
}

/**
 * Detects repository ecosystem and scaffolds `.specify/gates.yml`,
 * `.specify/memory/constitution.md`, and optionally `.github/workflows/docket-*.yml`.
 */
export function initRepository(options: InitOptions = {}): {
  installCmd: string;
  verifyCmds: string[];
  copiedWorkflows: string[];
} {
  const cwd = options.cwd ?? process.cwd();
  const detected = detectEcosystem(cwd);
  const installCmd = options.installCmd ?? detected.installCmd;
  const verifyCmds = options.verifyCmds?.length ? options.verifyCmds : detected.verifyCmds;
  const allowedPaths = detected.allowedPaths;
  const durationMinutes = options.durationMinutes ?? 120;

  mkdirSync(join(cwd, ".specify/memory"), { recursive: true });
  mkdirSync(join(cwd, ".github/workflows"), { recursive: true });

  const gatesYaml = `version: 1

lease:
  duration_minutes: ${durationMinutes}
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
          const out = execFileSync(check.cmd, check.args, {
            encoding: "utf8",
            stdio: ["ignore", "pipe", "pipe"],
          }).trim();
          const firstLine = out.split("\n")[0] ?? "";
          okLine(check.name, check.cmd === "git" ? firstLine : undefined);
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
    .option("-y, --yes", "Accept detected defaults without interactive prompts", false)
    .action(async (opts: { workflows?: boolean; yes?: boolean }) => {
      const detected = detectEcosystem();
      let installCmd = detected.installCmd;
      let verifyCmds = detected.verifyCmds;
      let durationMinutes = 120;
      let copyWorkflows = Boolean(opts.workflows);

      if (!opts.yes && process.stdin.isTTY && process.stdout.isTTY) {
        const rl = createInterface({ input, output });
        try {
          console.log(ui.bold("docket interactive setup"));
          const installAns = await rl.question(`Install command [${installCmd}]: `);
          if (installAns.trim()) installCmd = installAns.trim();

          const verifyDefault = verifyCmds.join(", ");
          const verifyAns = await rl.question(
            `Verification commands (comma-separated) [${verifyDefault}]: `
          );
          if (verifyAns.trim()) {
            verifyCmds = verifyAns
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean);
          }

          const durAns = await rl.question(`Lease duration in minutes [${durationMinutes}]: `);
          if (durAns.trim()) {
            const parsed = Number.parseInt(durAns.trim(), 10);
            if (!Number.isNaN(parsed) && parsed >= 15 && parsed <= 480) {
              durationMinutes = parsed;
            }
          }

          if (!copyWorkflows) {
            const wfAns = await rl.question(
              "Install GitHub Actions workflows into .github/workflows/? [Y/n]: "
            );
            copyWorkflows = wfAns.trim().toLowerCase() !== "n";
          }
        } finally {
          rl.close();
        }
      }

      const result = initRepository({
        workflows: copyWorkflows,
        installCmd,
        verifyCmds,
        durationMinutes,
      });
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

  program
    .command("grab <issueUrl>")
    .description("Lease an agent-ready issue, execute local agent, verify gates, and open PR")
    .option("--agent <name>", "Local coding agent CLI (claude | codex)", "claude")
    .option("--max-turns <n>", "Max agent reasoning turns per attempt", "25")
    .option("-y, --yes", "Skip interactive diff confirmation prompt before creating PR", false)
    .action(async (issueUrl: string, opts: { agent: string; maxTurns: string; yes?: boolean }) => {
      await executeGrab(issueUrl, opts);
    });

  program
    .command("release <issueUrl>")
    .description("Release an active issue lease and clean up local worktree")
    .action((issueUrl: string) => {
      executeRelease(issueUrl);
    });

  return program;
}

export interface GrabDeps {
  parseIssueUrl: typeof parseIssueUrl;
  getAuthenticatedUser: typeof getAuthenticatedUser;
  getDefaultBranch: typeof getDefaultBranch;
  acquireLease: typeof acquireLease;
  prepareIssueWorktree: typeof prepareIssueWorktree;
  loadGateConfig: typeof loadGateConfig;
  installDeps: (cmd: string, cwd: string) => void;
  compileTaskPrompt: typeof compileTaskPrompt;
  runAgent: typeof runAgent;
  stageUntracked: (worktreePath: string) => void;
  runAllGates: typeof runAllGates;
  getDiffSummaryForReview: typeof getDiffSummaryForReview;
  confirmDiff: (promptText: string) => Promise<boolean>;
  commitPushAndCreatePr: typeof commitPushAndCreatePr;
}

const defaultGrabDeps: GrabDeps = {
  parseIssueUrl,
  getAuthenticatedUser,
  getDefaultBranch,
  acquireLease,
  prepareIssueWorktree,
  loadGateConfig,
  installDeps(cmd, cwd) {
    spawnSync(cmd, {
      cwd,
      shell: true,
      stdio: "inherit",
      env: { ...process.env, CI: "true" },
    });
  },
  compileTaskPrompt,
  runAgent,
  stageUntracked(worktreePath) {
    execFileSync("git", ["-C", worktreePath, "add", "-N", "."], { stdio: "pipe" });
  },
  runAllGates,
  getDiffSummaryForReview,
  async confirmDiff(promptText) {
    const rl = createInterface({ input, output });
    try {
      const answer = await rl.question(promptText);
      return answer.trim().toLowerCase() === "y";
    } finally {
      rl.close();
    }
  },
  commitPushAndCreatePr,
};

/**
 * Executes the full `docket grab` workflow: lease acquisition, worktree isolation,
 * 3-attempt (initial + 2x self-correction) agent execution, human `[y/N]` checkpoint, and PR creation.
 */
export async function executeGrab(
  issueUrl: string,
  opts: { agent: string; maxTurns: string; yes?: boolean },
  deps: GrabDeps = defaultGrabDeps
): Promise<{ status: "submitted" | "aborted" | "exhausted"; prUrl?: string; report?: GateReport }> {
  const agent = opts.agent as SupportedAgent;
  if (agent !== "claude" && agent !== "codex") {
    throw new Error(`Unsupported agent: ${opts.agent}. Use 'claude' or 'codex'.`);
  }

  const { owner, repo, issueNumber } = deps.parseIssueUrl(issueUrl);
  const actor = deps.getAuthenticatedUser();
  const defaultBranch = deps.getDefaultBranch(owner, repo);

  const { title, body, lease } = await withSpinner(
    `Acquiring lease on ${owner}/${repo}#${issueNumber} as @${actor}...`,
    () => deps.acquireLease(owner, repo, issueNumber, actor)
  );
  okLine(`Lease active until ${lease.expires_at}`);

  const { worktreePath, branchName } = await withSpinner(
    `Preparing isolated git worktree off ${defaultBranch}...`,
    async () =>
      deps.prepareIssueWorktree({
        owner,
        repo,
        defaultBranch,
        issueNumber,
        contributorLogin: actor,
      })
  );

  const baseRef = `upstream/${defaultBranch}`;
  const config = deps.loadGateConfig({ fromGitRef: baseRef, cwd: worktreePath });

  deps.installDeps(config.setup.install_command, worktreePath);

  let retryFeedback: string | undefined;
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    console.log(ui.cyan(`\nRunning ${agent} (attempt ${attempt}/${maxAttempts})...`));
    const taskPath = deps.compileTaskPrompt({
      worktreePath,
      baseRef,
      issueNumber,
      issueTitle: title,
      issueBody: body,
      config,
      retryFeedback,
    });

    deps.runAgent({
      agent,
      worktreePath,
      taskPath,
      maxTurns: Number.parseInt(opts.maxTurns, 10),
    });

    deps.stageUntracked(worktreePath);

    const report = deps.runAllGates({
      baseRef,
      trustBaseConfig: true,
      cwd: worktreePath,
    });

    if (report.passed) {
      const diffSummary = deps.getDiffSummaryForReview(worktreePath, baseRef);
      console.log(ui.green("\nAll local gates passed. Diff summary:\n"));
      console.log(formatDiffStat(diffSummary));
      console.log(ui.dim(`\nWorktree path: ${worktreePath}`));

      if (!opts.yes) {
        const confirmed = await deps.confirmDiff(
          "\nHave you reviewed the diff and want to open this PR? [y/N]: "
        );
        if (!confirmed) {
          console.log("PR creation aborted. Worktree preserved for inspection.");
          console.log(ui.dim(`Run 'docket release ${issueUrl}' if you do not intend to submit.`));
          return { status: "aborted", report };
        }
      }

      console.log("Pushing branch and creating pull request...");
      const prUrl = deps.commitPushAndCreatePr({
        worktreePath,
        owner,
        repo,
        defaultBranch,
        contributorLogin: actor,
        branchName,
        issueNumber,
        issueTitle: title,
        agentName: agent,
        appendTrailer: config.disclosure.append_trailer,
        report,
      });
      okLine(`Pull request created: ${prUrl}`);
      return { status: "submitted", prUrl, report };
    }

    retryFeedback = report.violations.map((v) => `[${v.rule}] ${v.message}`).join("\n\n");
    console.error(ui.yellow(`Attempt ${attempt} failed gates:\n${retryFeedback}`));
  }

  console.error(
    ui.red(`\nExhausted ${maxAttempts} attempts without passing gates. PR creation blocked.`)
  );
  console.error(`Worktree preserved at: ${worktreePath}`);
  console.error(`Fix manually and push, or run: docket release ${issueUrl}`);
  if (deps === defaultGrabDeps) {
    process.exit(1);
  }
  return { status: "exhausted" };
}

/**
 * Releases an active issue lease on GitHub and removes the local worktree.
 */
export function executeRelease(
  issueUrl: string,
  deps: {
    parseIssueUrl: typeof parseIssueUrl;
    postReleaseComment: typeof postReleaseComment;
    removeIssueWorktree: typeof removeIssueWorktree;
  } = { parseIssueUrl, postReleaseComment, removeIssueWorktree }
): void {
  const { owner, repo, issueNumber } = deps.parseIssueUrl(issueUrl);
  deps.postReleaseComment(owner, repo, issueNumber);
  deps.removeIssueWorktree(owner, repo, issueNumber);
  okLine(`Released lease and cleaned worktree for ${owner}/${repo}#${issueNumber}.`);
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
