#!/usr/bin/env node
import { PolicyError } from "./core/policy.js";
import { AgentFailure, probeAgent } from "./agent/adapters.js";
import { execFileSync } from "node:child_process";
import { lstatSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { stdin as input, stdout as output } from "node:process";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { formatPreview, preview } from "./github/preview.js";
import { Command, CommanderError } from "commander";
import { installWorkflows, migrationPreview } from "./github/install.js";
import { registerReads, stop } from "./github/commands.js";
import { executeWork } from "./github/work.js";
import { runAllGates } from "./gate/runner.js";
import { DraftError, submit, verifyWorkspace, type SubmissionPreview } from "./git/submission.js";
import { workspace } from "./git/workspace.js";
import { cleanAllWorktrees } from "./git/worktree.js";
import { generateCompletionScript, SUPPORTED_SHELLS, type SupportedShell } from "./ui/completion.js";
import { failLine, okLine, ui } from "./ui/terminal.js";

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
  dryRun?: boolean;
  ciWorkflow?: string[];
  local?: boolean;
  installCmd?: string;
  verifyCmds?: string[];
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

export function initRepository(options: InitOptions = {}) {
  const cwd = options.cwd ?? process.cwd();
  const local = join(cwd, ".specify");
  const stat = lstatSync(local, { throwIfNoEntry: false });
  if (options.local && stat && !stat.isDirectory()) throw new Error("Expected a real .specify directory");
  const plan = installWorkflows(cwd, resolveTemplatesDir(), !!options.dryRun, options.ciWorkflow);
  if (!options.local || options.dryRun) return plan;
  const detected = detectEcosystem(cwd);
  const installCmd = options.installCmd ?? detected.installCmd;
  const verifyCmds = options.verifyCmds?.length ? options.verifyCmds : detected.verifyCmds;
  const allowedPaths = detected.allowedPaths;

  mkdirSync(local, { recursive: true });
  const gatesYaml = `version: 1

verification:
  commands:
${verifyCmds.map((c) => `    - "${c}"`).join("\n")}
  require_tests_modified: false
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

  const path = join(local, "gates.yml");
  if (!existsSync(path)) writeFileSync(path, gatesYaml, { flag: "wx" });
  return { ...plan, installCmd, verifyCmds };
}

export function createProgram(json = false): Command {
  const program = new Command();
  if (json) program.exitOverride().configureOutput({ writeErr: () => {} });

  program
    .name("docket")
    .description("Coordinate issue ownership and review evidence on GitHub")
    .version("0.2.0")
    .addHelpText(
      "after",
      `
Examples:
  $ docket doctor
  $ docket init --dry-run
  $ docket verify --base origin/main
  $ docket grab owner/repo#42 --agent claude --trust-project
  $ docket resume owner/repo#42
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
        return stop(!!opts.json, 2, "Expected owner/repo and a positive integer limit.");
      }
      try {
        const report = preview(repository, limit);
        console.log(opts.json ? JSON.stringify(report) : formatPreview(report));
      } catch {
        stop(!!opts.json, 5, "Cannot read the public repository. Check gh authentication and retry.");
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

      const agents: string[] = [];
      for (const agent of ["claude", "codex"] as const) {
        try {
          const version = probeAgent(agent, process.cwd());
          agents.push(agent);
          okLine(agent, version);
        } catch (error) {
          console.log(ui.dim(error instanceof AgentFailure ? error.message : `Unable to check ${agent}.`));
        }
      }
      if (agents.length === 0) {
        console.log("Coding agents are optional. Continue with a manual workspace.");
      } else {
        okLine(`Available agents: ${agents.join(", ")}`);
      }

      if (allOk) {
        console.log(
          ui.dim(
            "\nRun 'docket inspect owner/repo#42' to check ownership or 'docket init --dry-run' to preview installation."
          )
        );
      } else {
        console.log(ui.dim("\nNext: Fix the missing items above, then re-run 'docket doctor'."));
      }
    });

  program
    .command("init")
    .description("Prepare GitHub workflows for review")
    .option("--ci-workflow <name...>", "Refresh after these named pull_request workflows complete")
    .option("--workflows", "Deprecated. Workflows are installed by default")
    .option("--local", "Add optional local checks if absent")
    .option("--dry-run", "Inventory workflow changes without writing files")
    .action((opts: InitOptions & { workflows?: boolean }) => {
      if (opts.workflows) console.error("--workflows is deprecated. Use docket init.");
      try {
        const plan = initRepository(opts);
        if (opts.dryRun) {
          const preview = migrationPreview(process.cwd());
          if (preview) console.log("Review these optional .github/docket.yml additions. Existing local gates stay in place.\n" +
            preview.trimEnd().split("\n").map((line) => "+ " + line).join("\n"));
        }
        if (plan.available.length) console.log("PR workflows:", plan.available.join(", "));
        console.log("Refresh on workflow_run completion:", plan.triggers.join(", "));
        if (plan.checks.length) {
          const names = plan.checks.map(check => check.name.replace(/[\p{Cc}\p{Cf}]/gu, "")).join(", ");
          if (plan.triggers.length === 1) console.log("No CI trigger for " + names + ". For Actions, use --ci-workflow <name>.");
          else console.log("Confirm the selected workflows run these checks:", names);
        } else if (plan.available.length) {
          console.log("If you require Actions checks, select their workflows with --ci-workflow.");
        }
        if (plan.blocked.length) console.log("Resolve before installation:", plan.blocked.join(", "));
        console.log(opts.dryRun ? "Would install" : "Installed", plan.copiedWorkflows.join(", ") || "no new workflows");
        if (!plan.blocked.length && plan.copiedWorkflows.length) {
          console.log(opts.dryRun ? "Run docket init with your selection to write the files."
            : "Review and merge the workflow diff before posting /docket open.");
        }
      } catch (error) {
        process.exitCode = 2;
        console.error((error as Error).message);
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
      const cwd = process.cwd();
      const work = workspace(cwd);
      const report = work ? verifyWorkspace(cwd, work, opts) : runAllGates({
        baseRef: opts.base,
        trustProject: opts.trustProject,
        evidence: opts.evidence,
        trustBaseConfig: Boolean(opts.trustBaseConfig),
        outputJsonPath: opts.output,
      });

      if (work && opts.output) writeFileSync(opts.output, JSON.stringify(report, null, 2));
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
        return confirmDiff("Remove these workspaces? [y/N]: ");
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

  for (const name of ["grab", "resume", "release"]) {
    const command = program.command(name + " <issue>").option("--json", "Write one result");
    if (name !== "release") {
      if (name === "grab") command.option("--no-wait", "Return after requesting a claim");
      command.description(name === "grab" ? "Check ownership and prepare a local workspace" : "Continue the primary PR with review feedback")
        .option("--assisted", "Use an existing agent session without launching a client")
        .option("--agent <name>", "Run codex or claude locally")
        .option("--no-retry", "Skip the second agent run after a failed verification command")
        .option("--max-turns <n>", "Claude turn limit", "25")
        .option("--trust-project", "Allow local execution for this run");
    } else command.description("Release a Docket grant and retain all local files");
    command.action(async (issue, opts) => {
      const result = await executeWork(issue, name === "release", {
        ...opts, resume: name === "resume", progress: opts.json ? undefined : (text: string) => console.error(text),
      });
      process.exitCode = result.code;
      if (opts.json) console.log(JSON.stringify(result));
      else {
        console.log(result.message);
        if ("agent" in result && "report" in result) console.log(JSON.stringify({ agent: result.agent, verification: result.report }, null, 2));
      }
    });
  }

  program.command("submit")
    .description("Preview a verified patch and confirm a draft on your fork")
    .option("--title <title>", "Draft PR title")
    .option("--template <path>", "Select a repository PR template")
    .option("--body-file <path>", "Use a contributor-written PR body outside the checkout")
    .option("--json", "Preview without publishing")
    .action(async (opts) => {
      let preview;
      try {
        const interactive = !opts.json && input.isTTY && output.isTTY;
        const url = await submit(process.cwd(), { ...opts, prepareBody: interactive ? prepareBody : undefined }, async (value) => {
          preview = value;
          if (opts.json) return false;
          if (interactive) return reviewSubmission(value);
          console.log(printable([value.summary, value.patch, value.draft.body].join("\n")));
          return false;
        });
        if (opts.json) console.log(JSON.stringify(preview));
        if (url) console.log(url);
        else process.exitCode = 6;
      } catch (error) {
        if (error instanceof PolicyError) return stop(!!opts.json, 5, error.message);
        process.exitCode = 5;
        const reason = error instanceof DraftError ? printable(error.message)
          : "Check your workspace, GitHub access, template and verified evidence before retrying.";
        if (opts.json) console.log(JSON.stringify({ reason }));
        else console.error(reason);
      }
    });
  registerReads(program);
  return program;
}

function printable(text: string) {
  return text.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, "");
}

async function prepareBody(starter: string) {
  const path = join(mkdtempSync(join(tmpdir(), "docket-draft-")), "body.md");
  writeFileSync(path, starter, { mode: 0o600 });
  const retry = `docket submit --body-file "${path}"`;
  console.log(`Edit ${path} in your editor. Explain why, what changed and what remains uncertain.`);
  console.log("Keep the closing link, include evidence and follow the disclosure rules. Resume with " + retry);
  if (!await confirmDiff("Saved and ready to preview? [y/N] ", { input, output })) {
    throw new DraftError("Nothing published. Resume with " + retry);
  }
  return path;
}

export async function reviewSubmission(preview: SubmissionPreview, io: {
  input: NodeJS.ReadableStream; output: NodeJS.WritableStream;
} = { input, output }) {
  const rl = createInterface(io);
  const show = (text: string) => io.output.write(printable(text) + "\n");
  try {
    show(preview.summary);
    let confirmed = !preview.evidenceDraft;
    let disclosed = !preview.disclosureRequired;
    if (!disclosed) {
      show("AI disclosure required. Press A if included, or Q to edit with --body-file.");
    }
    if (preview.evidenceDraft) {
      show("\nProposed evidence\n" + preview.evidenceDraft);
      show("Press E to confirm this observation, or Q to revise it with docket verify --evidence.");
    }
    const acknowledge = preview.disclosureRequired ? "  [A] Disclosure" : "";
    rl.setPrompt(`\n[D] Diff  [P] Body  [E] Evidence${acknowledge}\n[S] Push and open draft  [Q] Quit  `);
    rl.prompt();
    for await (const key of rl) {
      switch (key.trim().toLowerCase()) {
        case "d": show(preview.patch); break;
        case "p": show(preview.draft.title + "\n\n" + preview.draft.body); break;
        case "e":
          show(preview.evidence ?? preview.evidenceDraft ?? "See the PR body for evidence.");
          if (!confirmed) show("Evidence confirmed.");
          confirmed = true;
          break;
        case "a":
          if (!disclosed) show("Disclosure acknowledged. The PR body is unchanged.");
          disclosed = true;
          break;
        case "s":
          if (confirmed && disclosed) return true;
          if (!confirmed) show("Confirm the evidence with E before submitting.");
          if (!disclosed) show("Press A if your disclosure is in the template, or Q to revise it.");
          break;
        case "q":
        case "": show("Nothing published. Edit your body or evidence and run docket submit again."); return false;
        default: show("Choose D, P, E, S or Q.");
      }
      rl.prompt();
    }
    return false;
  } finally {
    rl.close();
  }
}

export async function confirmDiff(promptText: string, io: {
  input: NodeJS.ReadableStream; output: NodeJS.WritableStream;
} = { input, output }) {
  const rl = createInterface({ input: io.input, output: io.output });
  try {
    return (await rl.question(promptText)).trim().toLowerCase() === "y";
  } finally {
    rl.close();
  }
}

const isMain = process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const json = process.argv.slice(2).includes("--json");
  createProgram(json)
    .parseAsync()
    .catch((err: unknown) => {
      if (err instanceof PolicyError) return stop(json, 5, err.message);
      if (err instanceof CommanderError) {
        if (err.exitCode !== 0) stop(json, 2, "Invalid arguments. Check the command help.");
        return;
      }
      if (json) return stop(true, 5, "Unable to complete the command. Check the workspace and access.");
      console.error(`${ui.red("Error:")} ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    });
}
