#!/usr/bin/env node
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { stdin as input, stdout as output } from "node:process";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { formatPreview, preview } from "./github/preview.js";
import { Command } from "commander";
import { registerReads } from "./github/commands.js";
import { compileTaskPrompt, runAgent, type SupportedAgent } from "./agent/adapters.js";
import { runAllGates, type GateReport } from "./gate/runner.js";
import { loadGateConfig } from "./gate/schema.js";
import {
  cleanAllWorktrees,
  commitPushAndCreatePr,
  getDiffSummaryForReview,
  prepareIssueWorktree,
} from "./git/worktree.js";
import {
  acquireLease,
  getAuthenticatedUser,
  getDefaultBranch,
  parseIssueUrl,
  postReleaseComment,
} from "./github/lease.js";
import { generateCompletionScript, SUPPORTED_SHELLS, type SupportedShell } from "./ui/completion.js";
import { failLine, formatDiffStat, okLine, ui, withSpinner } from "./ui/terminal.js";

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

/**
 * Interactive TTY prompt flow for `docket init`, confirming ecosystem defaults.
 */
export async function promptInitOptions(
  detected: { installCmd: string; verifyCmds: string[] },
  initialCopyWorkflows: boolean,
  ask: (q: string) => Promise<string>
): Promise<InitWizardResult> {
  let installCmd = detected.installCmd;
  let verifyCmds = detected.verifyCmds;
  let durationMinutes = 120;
  let copyWorkflows = initialCopyWorkflows;

  console.log(ui.bold("docket interactive setup"));
  const installAns = await ask(`Install command [${installCmd}]: `);
  if (installAns.trim()) installCmd = installAns.trim();

  const verifyDefault = verifyCmds.join(", ");
  const verifyAns = await ask(`Verification commands (comma-separated) [${verifyDefault}]: `);
  if (verifyAns.trim()) {
    verifyCmds = verifyAns
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }

  const durAns = await ask(`Lease duration in minutes [${durationMinutes}]: `);
  if (durAns.trim()) {
    const parsed = Number.parseInt(durAns.trim(), 10);
    if (!Number.isNaN(parsed) && parsed >= 15 && parsed <= 480) {
      durationMinutes = parsed;
    }
  }

  if (!copyWorkflows) {
    const wfAns = await ask("Install GitHub Actions workflows into .github/workflows/? [Y/n]: ");
    copyWorkflows = wfAns.trim().toLowerCase() !== "n";
  }

  return { installCmd, verifyCmds, durationMinutes, copyWorkflows };
}

export interface InitWizardResult {
  installCmd: string;
  verifyCmds: string[];
  durationMinutes: number;
  copyWorkflows: boolean;
}

export function createProgram(): Command {
  const program = new Command();

  program
    .name("docket")
    .description("Spec-first, lease-protected open-source contributions for AI coding agents")
    .version("0.0.1")
    .addHelpText(
      "after",
      `
Examples:
  $ docket doctor
  $ docket init --workflows
  $ docket verify --base origin/main
  $ docket grab owner/repo#42 --agent claude
  $ docket grab #42                          # auto-resolves repo from git remote
  $ docket release owner/repo#42
  $ docket completion zsh >> ~/.zshrc
`
    );

  program
    .command("preview <repository>")
    .description("Inspect recent GitHub PRs without installing Docket")
    .option("--limit <count>", "Maximum recent PRs", "50")
    .option("--json", "Print the sample and findings")
    .action((repository: string, opts: { limit: string; json?: boolean }) => {
      const limit = Number(opts.limit);
      if (!/^[a-zA-Z0-9-]+\/[a-zA-Z0-9_.-]+$/.test(repository) || !Number.isSafeInteger(limit) || limit < 1) {
        process.exitCode = 2;
        console.error("Expected owner/repo and a positive integer limit.");
        return;
      }
      try {
        const report = preview(repository, limit);
        console.log(opts.json ? JSON.stringify(report) : formatPreview(report));
      } catch {
        process.exitCode = 5;
        console.error("Cannot read the public repository. Check gh authentication and retry.");
      }
    });

  program
    .command("doctor")
    .description("Verify git, gh CLI authentication, and local coding agent availability")
    .action(() => {
      let allOk = true;
      const required = [
        { name: "Git", cmd: "git", args: ["--version"], hint: "Install git from https://git-scm.com" },
        { name: "GitHub CLI auth", cmd: "gh", args: ["auth", "status"], hint: "Run: gh auth login" },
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
          failLine(check.name, `(${check.hint})`);
          process.exitCode = 1;
          allOk = false;
        }
      }

      const agents = ["claude", "codex"].filter(
        (bin) => spawnSync(bin, ["--version"], { stdio: "ignore" }).status === 0
      );
      if (agents.length === 0) {
        failLine("Local coding agent", "(install 'claude' or 'codex' CLI)");
        process.exitCode = 1;
        allOk = false;
      } else {
        okLine(`Available agents: ${agents.join(", ")}`);
      }

      if (allOk) {
        console.log(
          ui.dim(
            "\nNext: Run 'docket grab owner/repo#42' to claim an issue, or 'docket init' in a repo to set up gates."
          )
        );
      } else {
        console.log(ui.dim("\nNext: Fix the missing items above, then re-run 'docket doctor'."));
      }
    });

  program
    .command("init")
    .description("Scaffold .specify/gates.yml and .specify/memory/constitution.md in current repo")
    .option("--workflows", "Copy docket GitHub Actions workflow templates into .github/workflows", false)
    .option("-y, --yes", "Accept detected defaults without interactive prompts", false)
    .action(async (opts: { workflows?: boolean; yes?: boolean }) => {
      const detected = detectEcosystem();
      let initOpts: InitWizardResult = {
        installCmd: detected.installCmd,
        verifyCmds: detected.verifyCmds,
        durationMinutes: 120,
        copyWorkflows: Boolean(opts.workflows),
      };

      if (!opts.yes && process.stdin.isTTY && process.stdout.isTTY) {
        const rl = createInterface({ input, output });
        try {
          initOpts = await promptInitOptions(detected, initOpts.copyWorkflows, (q) => rl.question(q));
        } finally {
          rl.close();
        }
      }

      const result = initRepository({
        workflows: initOpts.copyWorkflows,
        installCmd: initOpts.installCmd,
        verifyCmds: initOpts.verifyCmds,
        durationMinutes: initOpts.durationMinutes,
      });
      okLine("Initialized .specify/gates.yml and .specify/memory/constitution.md");
      if (result.copiedWorkflows.length > 0) {
        okLine("Installed .github/workflows/", result.copiedWorkflows.join(", "));
        console.log(
          ui.dim(
            "Next: Create 'agent-ready', 'leased', and 'ready-to-merge' labels on GitHub, customize .specify/gates.yml, and run 'docket verify --base HEAD'."
          )
        );
      } else {
        console.log(
          ui.dim(
            "Next: Run 'docket init --workflows -y' to install GitHub Actions workflows, or 'docket verify --base HEAD' to test local gates."
          )
        );
      }
    });

  program
    .command("verify")
    .description("Run deterministic diff and test gates against a base git ref")
    .option("--base <ref>", "Base git ref to diff against", "origin/main")
    .option("--trust-project", "Run project commands in a disposable checkout for this run")
    .option("--evidence <text>", "Record a contributor observation")
    .option("--trust-base-config", "Load .specify/gates.yml from base git ref", false)
    .option("--output <path>", "Write JSON gate report to path")
    .option("--json", "Print JSON gate report to stdout", false)
    .action((opts: { base: string; trustProject?: boolean; evidence?: string; trustBaseConfig?: boolean; output?: string; json?: boolean }) => {
      const report = runAllGates({
        baseRef: opts.base,
        trustProject: opts.trustProject,
        evidence: opts.evidence,
        trustBaseConfig: Boolean(opts.trustBaseConfig),
        outputJsonPath: opts.output,
      });

      if (opts.json) {
        console.log(JSON.stringify(report));
      } else {
        console.log(`Candidate ${report.candidate_tree} against ${report.base_sha}`);
        for (const path of report.paths) console.log(JSON.stringify(path));
        for (const result of report.command_results) console.log(`Exit ${result.exit_code}  ${result.command}`);
        for (const command of report.skipped_commands) console.log(`Skipped  ${command}`);
        if (report.evidence) console.log(`Contributor reports  ${report.evidence}`);
        console.log(`Unchecked  ${report.unchecked.join(", ")}`);
        for (const v of report.violations) console.error(`[${v.rule}] ${v.message}`);
        if (report.passed) console.log(`Inspected ${report.files_changed} files.`);
      }
      if (!report.passed) process.exitCode = report.violations.some((v) => v.rule === "trust_required") ? 6 : 4;
    });

  program
    .command("clean")
    .description("Preview and confirm removal of clean, published workspaces")
    .action(async () => {
      const count = await cleanAllWorktrees(async (paths) => {
        console.log(paths.join("\n"));
        if (!input.isTTY) {
          process.exitCode = 6;
          return false;
        }
        return defaultGrabDeps.confirmDiff("Remove these workspaces? [y/N]: ");
      });
      console.log(count ? `Removed ${count} workspace(s).` : "No safe workspaces selected for removal.");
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
    .command("grab <issue>")
    .description("Lease an agent-ready issue (owner/repo#42, #42, or URL), run agent, verify, and open PR")
    .option("--trust-project", "Allow local project and agent execution for this run")
    .option("--agent <name>", "Local coding agent CLI (claude | codex)", "claude")
    .option("--max-turns <n>", "Max agent reasoning turns per attempt", "25")
    .option("-y, --yes", "Skip interactive diff confirmation prompt before creating PR", false)
    .action(async (issue: string, opts: { trustProject?: boolean; agent: string; maxTurns: string; yes?: boolean }) => {
      await executeGrab(issue, opts);
    });

  program
    .command("release <issue>")
    .description("Release an active issue lease (owner/repo#42, #42, or URL) and keep local files")
    .action((issue: string) => {
      executeRelease(issue);
    });

  registerReads(program);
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
  runAgent: (params: Parameters<typeof runAgent>[0]) => void;
  stageUntracked: (worktreePath: string) => void;
  runAllGates: (options: Parameters<typeof runAllGates>[0]) => GateReport;
  getDiffSummaryForReview: typeof getDiffSummaryForReview;
  confirmDiff: (
    promptText: string,
    io?: { input: NodeJS.ReadableStream; output: NodeJS.WritableStream }
  ) => Promise<boolean>;
  commitPushAndCreatePr: typeof commitPushAndCreatePr;
}

export const defaultGrabDeps: GrabDeps = {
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
  async confirmDiff(promptText, io = { input, output }) {
    const rl = createInterface({ input: io.input, output: io.output });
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
  opts: { trustProject?: boolean; agent: string; maxTurns: string; yes?: boolean },
  deps: GrabDeps = defaultGrabDeps
): Promise<{ status: "submitted" | "aborted" | "exhausted"; prUrl?: string; report?: GateReport }> {
  const agent = opts.agent as SupportedAgent;
  if (agent !== "claude" && agent !== "codex") {
    throw new Error(`Unsupported agent: ${opts.agent}. Use 'claude' or 'codex'.`);
  }

  if (!opts.trustProject) {
    console.error("Review the project before running grab with --trust-project.");
    process.exitCode = 6;
    return { status: "aborted" };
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
      trustProject: opts.trustProject,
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
          console.log(
            ui.dim(
              `Next: Inspect changes at ${worktreePath}, or run 'docket release ${owner}/${repo}#${issueNumber}' to free the issue.`
            )
          );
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
      console.log(
        ui.dim(
          "Next: Monitor CI checks on your PR, or run 'docket clean' later to prune cached workspaces."
        )
      );
      return { status: "submitted", prUrl, report };
    }

    retryFeedback = report.violations.map((v) => `[${v.rule}] ${v.message}`).join("\n\n");
    console.error(ui.yellow(`Attempt ${attempt} failed gates:\n${retryFeedback}`));
  }

  console.error(
    ui.red(`\nExhausted ${maxAttempts} attempts without passing gates. PR creation blocked.`)
  );
  console.error(`Worktree preserved at: ${worktreePath}`);
  console.error(
    `Next: Fix manually at ${worktreePath} and run 'docket verify --base ${baseRef}', or run 'docket release ${owner}/${repo}#${issueNumber}'.`
  );
  if (deps === defaultGrabDeps) {
    process.exit(1);
  }
  return { status: "exhausted" };
}

/**
 * Releases an active issue lease on GitHub and preserves the local worktree.
 */
export function executeRelease(
  issueUrl: string,
  deps: {
    parseIssueUrl: typeof parseIssueUrl;
    postReleaseComment: typeof postReleaseComment;
  } = { parseIssueUrl, postReleaseComment }
): void {
  const { owner, repo, issueNumber } = deps.parseIssueUrl(issueUrl);
  deps.postReleaseComment(owner, repo, issueNumber);
  okLine(`Requested release and kept workspace for ${owner}/${repo}#${issueNumber}.`);
  console.log(
    ui.dim("Next: Run 'docket grab <other-issue>' to pick up another issue, or 'docket clean'.")
  );
}

const isMain = process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  createProgram()
    .parseAsync()
    .catch((err: unknown) => {
      console.error(`${ui.red("Error:")} ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    });
}
