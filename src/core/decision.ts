import { z } from "zod";
import type { buildBrief } from "./invitation.js";
import type { Ownership, Pull } from "./ownership.js";

const id = z.int().positive();
export const issueSchema = z.strictObject({
  schema: z.literal("docket.issue/v1"),
  repository_id: id,
  issue: id,
  revision: id,
  mode: z.enum(["select", "self"]),
  state: z.enum(["ask", "available", "owned", "bound", "paused", "changed", "attention", "retired"]),
  holder_id: id.nullable(),
  holder_login: z.string().nullable(),
  expires_at: z.iso.datetime().nullable(),
  primary_pr: id.nullable(),
  related_prs: z.array(id),
  labels: z.array(z.string()).optional(),
  goal: z.string(),
  acceptance: z.array(z.string()).optional(),
  review: z.string().optional(),
  exclude: z.array(z.string()),
  evidence: z.string(),
  scope: z.string().nullable(),
  reason: z.string(),
  observed_at: z.iso.datetime(),
});

export type Issue = z.infer<typeof issueSchema>;
export type NextAction = "ASK" | "OTHER" | "START" | "RESUME" | "STOP";

export function describeIssue(input: {
  repositoryId: number;
  labels?: string[] | undefined;
  number: number;
  revision: number;
  brief: ReturnType<typeof buildBrief>;
  ownership: Ownership;
  pulls: Pull[];
  observedAt: number;
}): Issue {
  const { ownership, brief, pulls } = input;
  const { grant, binding } = ownership;
  return issueSchema.parse({
    schema: "docket.issue/v1",
    repository_id: input.repositoryId,
    issue: input.number,
    revision: input.revision,
    mode: brief.mode,
    state: ownership.state,
    holder_id: grant?.holder.id ?? null,
    holder_login: grant?.holder.login ?? null,
    expires_at: grant?.expires == null ? null : new Date(grant.expires).toISOString(),
    primary_pr: pulls.find((pr) => pr.id === binding?.id)?.number ?? null,
    related_prs: pulls.filter((pr) => pr.state === "open" && pr.id !== binding?.id).map((pr) => pr.number),
    ...(input.labels && { labels: input.labels }),
    goal: brief.goal,
    ...(brief.acceptance && { acceptance: brief.acceptance }),
    ...(brief.review && { review: brief.review }),
    exclude: brief.exclude,
    evidence: brief.evidence,
    scope: brief.scope,
    reason: ownership.reason,
    observed_at: new Date(input.observedAt).toISOString(),
  });
}

/** Only call with live GitHub facts. Parsing a copied issue never establishes permission. */
export function nextAction(input: unknown, viewer: number | null, now: number): NextAction {
  const parsed = issueSchema.safeParse(input);
  if (!parsed.success || !id.safeParse(viewer).success) return "STOP";
  const issue = parsed.data;
  const age = now - Date.parse(issue.observed_at);
  if (age < 0 || age > 60_000 || (issue.expires_at && Date.parse(issue.expires_at) <= now)) return "STOP";
  if (issue.state === "ask" || issue.state === "available") return "ASK";
  if (issue.state !== "owned" && issue.state !== "bound") return "STOP";
  if (!issue.holder_id || !issue.holder_login || (issue.state === "bound") !== !!issue.primary_pr) return "STOP";
  if (issue.holder_id !== viewer) return "OTHER";
  return issue.primary_pr ? "RESUME" : "START";
}

export function markdownBrief(issue: Issue, action?: NextAction) {
  const instructions = {
    ASK: issue.mode === "self" ? "Request /docket claim and wait for confirmation." : "Propose an approach and wait for assignment.",
    OTHER: "Review existing work or choose another issue.",
    START: "Reproduce the problem and keep the patch local for review.",
    RESUME: "Read the latest feedback and continue on the existing PR.",
    STOP: "Wait for confirmation before editing.",
  };
  return [
    `**#${issue.issue} · ${issue.state} · revision ${issue.revision}**`,
    issue.holder_login && `Owner: ${issue.holder_login}`,
    issue.expires_at && `Expires: ${issue.expires_at}`,
    issue.primary_pr && `Primary PR: #${issue.primary_pr}`,
    issue.related_prs.length && `Related PRs: ${issue.related_prs.map((pr) => "#"+pr).join(", ")}`,
    `Goal: ${issue.goal}`,
    issue.acceptance && "**Acceptance criteria**\n" + issue.acceptance.map((line) => "- " + line).join("\n"),
    ...issue.exclude.map((line) => `Exclude: ${line}`),
    `Evidence: ${issue.evidence}`,
    issue.review && `Review: ${issue.review}`,
    issue.scope && `Scope: ${issue.scope}`,
    action && `**${action}** · ${instructions[action]}`,
    `${issue.reason} · Checked ${issue.observed_at}`,
  ].filter(Boolean).join("\n\n");
}
