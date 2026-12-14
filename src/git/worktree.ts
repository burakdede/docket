import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readdirSync, realpathSync, readFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import type { GateReport } from "../gate/runner.js";

/**
 * Resolves the local docket home directory (defaults to `~/.docket`, overridable via `DOCKET_HOME`).
 */
export function getDocketHome(): string {
  return process.env.DOCKET_HOME || join(homedir(), ".docket");
}

/**
 * Computes the isolated git worktree directory for a repository issue.
 */
export function getWorktreePath(owner: string, repo: string, issueNumber: number): string {
  return join(getDocketHome(), "workspaces", `${owner}-${repo}-issue-${issueNumber}`);
}

/**
 * Ensures `.docket/` is listed in the worktree's local `.git/info/exclude` file
 * so prompt artifacts never pollute `git status`.
 */
export function ensureDocketExcluded(worktreePath: string): void {
  const gitCommonDir = execFileSync("git", ["-C", worktreePath, "rev-parse", "--git-common-dir"], {
    encoding: "utf8",
  }).trim();
  const excludePath = join(gitCommonDir, "info", "exclude");
  mkdirSync(join(gitCommonDir, "info"), { recursive: true });
  const currentExclude = existsSync(excludePath) ? readFileSync(excludePath, "utf8") : "";
  if (!currentExclude.includes(".docket/")) {
    appendFileSync(excludePath, "\n.docket/\n", "utf8");
  }
}

/**
 * Formats the commit message with an optional `Assisted-by: <agent> via docket` trailer.
 */
export function formatCommitMessage(params: {
  issueNumber: number;
  issueTitle: string;
  agentName: string;
  appendTrailer: boolean;
}): string {
  const trailer = params.appendTrailer ? `\n\nAssisted-by: ${params.agentName} via docket` : "";
  return `fix: resolve #${params.issueNumber} (${params.issueTitle})${trailer}`;
}

/**
 * Formats the pull request body with single-issue `Closes #<num>`, pre-flight gate metrics,
 * and an optional `Assisted-by: <agent> via docket` disclosure trailer.
 */
export function formatPrBody(params: {
  issueNumber: number;
  agentName: string;
  appendTrailer: boolean;
  report: GateReport;
}): string {
  return [
    `Closes #${params.issueNumber}`,
    "",
    "### docket Local Pre-Flight Report",
    `- **Files changed:** ${params.report.files_changed}`,
    `- **Lines added:** ${params.report.lines_added} (${params.report.bytes_added} bytes)`,
    `- **Verification commands:** ${params.report.command_results.map((c) => `\`${c.command}\` (exit 0)`).join(", ") || "none"}`,
    ...(params.appendTrailer ? ["", `Assisted-by: ${params.agentName} via docket`] : []),
  ].join("\n");
}

/**
 * Resume the existing issue branch so repeated preparation never resets local work.
 */
export function prepareIssueWorktree(params: {
  owner: string;
  repo: string;
  defaultBranch: string;
  issueNumber: number;
  contributorLogin: string;
  upstreamUrl?: string;
  skipForkEnsure?: boolean;
}): { worktreePath: string; branchName: string; forkFullName: string } {
  const docketHome = getDocketHome();
  const mirrorDir = join(docketHome, "mirrors", params.owner, `${params.repo}.git`);
  const worktreePath = getWorktreePath(params.owner, params.repo, params.issueNumber);
  const branchName = `docket/issue-${params.issueNumber}`;
  const upstreamUrl = params.upstreamUrl ?? `https://github.com/${params.owner}/${params.repo}.git`;

  mkdirSync(join(docketHome, "mirrors", params.owner), { recursive: true });
  mkdirSync(join(docketHome, "workspaces"), { recursive: true });

  if (!params.skipForkEnsure) {
    execFileSync("gh", ["repo", "fork", `${params.owner}/${params.repo}`, "--remote=false"], {
      stdio: "pipe",
    });
  }
  const forkFullName = `${params.contributorLogin}/${params.repo}`;
  const forkUrl = `https://github.com/${forkFullName}.git`;

  if (!existsSync(mirrorDir)) {
    execFileSync("git", ["clone", "--bare", upstreamUrl, mirrorDir], { stdio: "pipe" });
  }
  execFileSync(
    "git",
    ["--git-dir", mirrorDir, "fetch", "--prune", upstreamUrl, "+refs/heads/*:refs/remotes/upstream/*"],
    { stdio: "pipe" }
  );

  if (existsSync(worktreePath)) {
    if (managedMirror(worktreePath) !== realpathSync(mirrorDir) ||
        workspaceGit(worktreePath, "branch", "--show-current") !== branchName ||
        workspaceGit(worktreePath, "remote", "get-url", "fork") !== forkUrl) {
      throw new Error(`Workspace belongs to another checkout or fork: ${worktreePath}`);
    }
    return { worktreePath, branchName, forkFullName };
  }

  const existing = execFileSync(
    "git", ["--git-dir", mirrorDir, "branch", "--list", branchName], { encoding: "utf8" }
  ).trim();
  const start = existing
    ? [worktreePath, branchName]
    : ["-b", branchName, worktreePath, `upstream/${params.defaultBranch}`];
  execFileSync("git", ["--git-dir", mirrorDir, "worktree", "add", ...start], { stdio: "pipe" });

  const remotes = execFileSync("git", ["-C", worktreePath, "remote"], { encoding: "utf8" })
    .split("\n")
    .map((r) => r.trim())
    .filter(Boolean);
  if (remotes.includes("fork")) {
    execFileSync("git", ["-C", worktreePath, "remote", "set-url", "fork", forkUrl], {
      stdio: "pipe",
    });
  } else {
    execFileSync("git", ["-C", worktreePath, "remote", "add", "fork", forkUrl], { stdio: "pipe" });
  }
  ensureDocketExcluded(worktreePath);

  return { worktreePath, branchName, forkFullName };
}

/**
 * Returns `git diff --stat <baseRef>...HEAD` for human diff inspection prior to PR creation.
 */
export function getDiffSummaryForReview(worktreePath: string, baseRef: string): string {
  return execFileSync("git", ["-C", worktreePath, "diff", "--stat", `${baseRef}...HEAD`], {
    encoding: "utf8",
  }).trim();
}

/**
 * Removes `.docket/`, commits all changes with disclosure trailers, force-pushes with lease
 * to the contributor's fork, and opens the pull request via `gh pr create`.
 */
export function commitPushAndCreatePr(params: {
  worktreePath: string;
  owner: string;
  repo: string;
  defaultBranch: string;
  contributorLogin: string;
  branchName: string;
  issueNumber: number;
  issueTitle: string;
  agentName: string;
  appendTrailer: boolean;
  report: GateReport;
}): string {
  rmSync(join(params.worktreePath, ".docket"), { recursive: true, force: true });

  execFileSync("git", ["-C", params.worktreePath, "add", "-A"], { stdio: "pipe" });

  const commitMsg = formatCommitMessage({
    issueNumber: params.issueNumber,
    issueTitle: params.issueTitle,
    agentName: params.agentName,
    appendTrailer: params.appendTrailer,
  });
  execFileSync("git", ["-C", params.worktreePath, "commit", "-m", commitMsg], { stdio: "pipe" });

  execFileSync(
    "git",
    ["-C", params.worktreePath, "push", "--force-with-lease", "fork", `HEAD:${params.branchName}`],
    { stdio: "pipe" }
  );

  const prBody = formatPrBody({
    issueNumber: params.issueNumber,
    agentName: params.agentName,
    appendTrailer: params.appendTrailer,
    report: params.report,
  });

  return execFileSync(
    "gh",
    [
      "pr",
      "create",
      "--repo",
      `${params.owner}/${params.repo}`,
      "--base",
      params.defaultBranch,
      "--head",
      `${params.contributorLogin}:${params.branchName}`,
      "--title",
      `fix: ${params.issueTitle} (#${params.issueNumber})`,
      "--body",
      prBody,
    ],
    { cwd: params.worktreePath, encoding: "utf8" }
  ).trim();
}

function workspaceGit(path: string, ...args: string[]): string {
  return execFileSync("git", ["-C", path, ...args], { encoding: "utf8", stdio: "pipe" }).trim();
}

function managedMirror(path: string): string | undefined {
  const mirrors = join(getDocketHome(), "mirrors");
  if (!existsSync(mirrors) || !existsSync(join(path, ".git"))) return;
  const mirror = realpathSync(workspaceGit(path, "rev-parse", "--path-format=absolute", "--git-common-dir"));
  if (dirname(dirname(mirror)) !== realpathSync(mirrors)) return;
  const branch = workspaceGit(path, "branch", "--show-current");
  const match = /^docket\/issue-(\d+)$/.exec(branch);
  if (!match) return;
  const expected = getWorktreePath(basename(dirname(mirror)), basename(mirror, ".git"), Number(match[1]));
  if (path === expected) return mirror;
}

function removableMirror(path: string): string | undefined {
  const mirror = managedMirror(path);
  if (!mirror || workspaceGit(path, "status", "--porcelain", "--ignored", "--untracked-files=all")) return;
  if (!workspaceGit(path, "branch", "-r", "--contains", "HEAD", "--list", "upstream/*", "fork/*")) return;
  return mirror;
}

/** Recheck the preview after confirmation because local files can change while the prompt is open. */
export async function cleanAllWorktrees(confirm: (paths: string[]) => Promise<boolean>): Promise<number> {
  const root = join(getDocketHome(), "workspaces");
  if (!existsSync(root)) return 0;
  const paths = readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(root, entry.name))
    .filter(removableMirror);
  if (!paths.length || !(await confirm(paths))) return 0;

  let removed = 0;
  for (const path of paths) {
    const mirror = removableMirror(path);
    if (!mirror) continue;
    execFileSync("git", ["--git-dir", mirror, "worktree", "remove", path], { stdio: "pipe" });
    removed++;
  }
  return removed;
}
