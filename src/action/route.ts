import { z } from "zod";

const number = z.int().positive();
const item = z.object({ number });
const event = z.object({
  repository: z.object({ full_name: z.string(), private: z.literal(false), default_branch: z.string() }),
  issue: item.extend({ pull_request: z.object({}).optional() }).optional(),
  pull_request: item.optional(),
  check_run: z.object({ pull_requests: z.array(item) }).optional(),
  workflow_run: z.object({ pull_requests: z.array(item) }).optional(),
  ref: z.string().optional(),
});

export interface Targets {
  linkedIssues: (pr: number) => number[];
  managedIssues: () => number[];
}

/** Resolve every write to its issue queue, including both sides of a relink. */
export function route(name: string, repository: string, payload: unknown, targets: Targets): number[] {
  const data = event.parse(payload);
  if (data.repository.full_name !== repository) throw new Error("Repository mismatch");
  const { issue, pull_request: pr } = data;
  let issues: number[] = [];
  if (name === "issues" || name === "issue_comment") {
    if (!issue) throw new Error("Missing issue");
    issues = issue.pull_request ? targets.linkedIssues(issue.number) : [issue.number];
  } else if (name === "pull_request_target") {
    if (!pr) throw new Error("Missing pull request");
    issues = targets.linkedIssues(pr.number);
  } else if (name === "check_run" || name === "workflow_run") {
    const run = name === "check_run" ? data.check_run : data.workflow_run;
    if (!run) throw new Error("Missing run");
    issues = run.pull_requests.flatMap((pull) => targets.linkedIssues(pull.number));
  } else if (name === "schedule" || name === "workflow_dispatch" ||
      (name === "push" && data.ref === `refs/heads/${data.repository.default_branch}`)) {
    issues = targets.managedIssues();
  }
  return [...new Set(z.array(number).parse(issues))].sort((a, b) => a - b);
}
