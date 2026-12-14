import { join } from "node:path";
import { rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import type { GateReport } from "../../../src/gate/runner.js";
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
