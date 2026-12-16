import { z } from "zod";

import { api } from "../github/read.js";

const number = z.int().positive();
const item = z.object({ number });
const event = z.object({
  repository: z.object({ full_name: z.string(), private: z.literal(false), default_branch: z.string() }),
  action: z.string().optional(),
  label: z.object({ name: z.string(), description: z.string().nullish() }).nullish(),
  issue: item.extend({ pull_request: z.object({}).optional() }).optional(),
  pull_request: item.optional(),
  check_run: z.object({ pull_requests: z.array(item) }).optional(),
  workflow_run: z.object({ head_sha: z.string().regex(/^[a-f0-9]{40}$/).optional(), pull_requests: z.array(item) }).optional(),
  ref: z.string().optional(),
});

export interface Targets {
  linkedIssues: (pr: number) => number[];
  managedIssues: () => number[];
}

/** Resolve every write to its issue queue, including both sides of a relink. */
export function route(name: string, repository: string, payload: unknown, targets: Targets, read = api): number[] {
  const data = event.parse(payload);
  if (data.repository.full_name !== repository) throw new Error("Repository mismatch");
  const { issue, pull_request: pr } = data;
  let issues: number[] = [];
  if (name === "issues" || name === "issue_comment") {
    if (!issue) throw new Error("Missing issue");
    if (name === "issues" && (data.action === "labeled" || data.action === "unlabeled") &&
        data.label?.name.startsWith("docket:") && data.label.description === "Managed by Docket") return [];
    issues = issue.pull_request ? targets.linkedIssues(issue.number) : [issue.number];
  } else if (name === "pull_request_target") {
    if (!pr) throw new Error("Missing pull request");
    issues = targets.linkedIssues(pr.number);
  } else if (name === "check_run" || name === "workflow_run") {
    const run = name === "check_run" ? data.check_run : data.workflow_run;
    if (!run) throw new Error("Missing run");
    let pulls = run.pull_requests;
    if (!pulls.length && name === "workflow_run") {
      const sha = data.workflow_run?.head_sha;
      if (!sha) throw new Error("Missing workflow head");
      const associated = item.extend({
        base: z.object({ repo: z.object({ full_name: z.string() }) }),
        head: z.object({ sha: z.string() }),
      });
      pulls = z.array(associated).parse(read(`repos/${repository}/commits/${sha}/pulls?per_page=100`, true))
        .filter((pull) => pull.base.repo.full_name === repository && pull.head.sha === sha);
    }
    issues = pulls.flatMap((pull) => targets.linkedIssues(pull.number));
  } else if (name === "schedule" || name === "workflow_dispatch" ||
      (name === "push" && data.ref === `refs/heads/${data.repository.default_branch}`)) {
    issues = targets.managedIssues();
  }
  return [...new Set(z.array(number).parse(issues))].sort((a, b) => a - b);
}
