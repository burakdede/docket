import { PolicyError } from "../core/policy.js";
import { terminalIssue, terminalList } from "../ui/invitations.js";
import type { Command } from "commander";
import { z } from "zod";
import { markdownBrief, nextAction, type Issue } from "../core/decision.js";
import { parseIssueUrl } from "./lease.js";
import { api, githubReader } from "./read.js";

const repositoryName = z.string().regex(/^[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+$/);
const viewer = z.object({ id: z.int().positive() });

export function stop(json: boolean, status: number, reason: string) {
  process.exitCode = status;
  if (json) console.log(JSON.stringify({ action: "STOP", reason }));
  else console.error(reason);
}

export function registerReads(program: Command, reader = githubReader, request = api) {
  program.command("inspect <issue>")
    .description("Check current ownership and the next step on GitHub")
    .option("--agent", "Check whether an agent may assist without claiming work")
    .option("--json", "Write one viewer-specific decision")
    .option("--format <format>", "Output format (terminal, markdown, json)", process.stdout.isTTY ? "terminal" : "markdown")
    .action((input: string, opts: { agent?: boolean; json?: boolean; format: string }) => {
      const json = !!opts.json || opts.format === "json";
      let coords;
      try {
        coords = parseIssueUrl(input);
        repositoryName.parse(`${coords.owner}/${coords.repo}`);
        z.int().positive().parse(coords.issueNumber);
        z.enum(["terminal", "markdown", "json"]).parse(opts.format);
      } catch {
        return stop(json, 2, "Expected owner/repo#number and terminal, markdown or json format.");
      }
      try {
        const actor = viewer.parse(request("user"));
        const { owner, repo, issueNumber } = coords;
        const snapshot = reader(`${owner}/${repo}`).inspect(issueNumber);
        if (!snapshot) return stop(json, 0, "No current invitation. Ask a maintainer.");
        const { facts: issue, agentAccess } = snapshot;
        if (opts.agent && !agentAccess.allowed) {
          return stop(json, 0, agentAccess.reason + ` https://github.com/${owner}/${repo}/issues/${issueNumber}`);
        }
        const action = nextAction(issue, actor.id, Date.now());
        if (json) console.log(JSON.stringify({ ...issue, action }));
        else if (opts.format === "terminal") console.log(terminalIssue(owner + "/" + repo, issue, action));
        else console.log(markdownBrief(issue, action));
      } catch (error) {
        stop(json, 5, error instanceof PolicyError ? error.message : "Unable to verify ownership. Check GitHub access and retry.");
      }
    });

  program.command("list <repository>")
    .description("List current invitations from GitHub")
    .option("--state <state>", "Filter by invitation state")
    .option("--label <label>", "Match a project label")
    .option("--limit <count>", "Stop after this many matching invitations")
    .option("--json", "Write one JSON object")
    .action((repository: string, opts: { state?: string; label?: string; limit?: string; json?: boolean }) => {
      if (!repositoryName.safeParse(repository).success) return stop(!!opts.json, 2, "Expected owner/repo.");
      const limit = Number(opts.limit ?? Number.MAX_SAFE_INTEGER);
      if (!Number.isSafeInteger(limit) || limit < 1) return stop(!!opts.json, 2, "Expected a positive integer limit.");
      try {
        const source = reader(repository);
        const issues: Issue[] = [];
        const advertised = opts.limit && opts.state === "available" ? "available" : undefined;
        for (const number of source.managedIssues(advertised)) {
          const issue = source.inspect(number)?.facts;
          if (!issue || (opts.state && issue.state !== opts.state)) continue;
          if (opts.label && !issue.labels?.some(label => label.toLowerCase() === opts.label!.toLowerCase())) continue;
          issues.push(issue);
          if (issues.length === limit) break;
        }
        if (opts.json) console.log(JSON.stringify({ repository, issues }));
        else if (!issues.length) console.log("No matching invitations in " + repository + ".");
        else if (process.stdout.isTTY) console.log(terminalList(repository, issues));
        else {
          const lines = [opts.state === "available" ? "Available contributions" : "Invitations in " + repository];
          for (const issue of issues) {
            const mode = issue.mode === "self" ? "Self-service" : "Maintainer selection";
            const details = [...(issue.labels ?? []), mode];
            if (issue.state !== opts.state) details.push(issue.state);
            lines.push(`#${issue.issue}  ${issue.goal.split("\n")[0]}\n      ${details.join(" · ")}`);
          }
          console.log(lines.join("\n\n"));
        }
      } catch (error) {
        stop(!!opts.json, 5, error instanceof PolicyError ? error.message : "Unable to read invitations. Check GitHub access and retry.");
      }
    });
}
