import { z } from "zod";
import { parseCommand } from "../core/invitation.js";
import { findCard, marker } from "../core/card.js";
import { readEvidence } from "../core/evidence.js";
import type { Pull } from "../core/ownership.js";
import type { Policy } from "../core/policy.js";
import { assessChecks, reviewComparison, reviewQueue, type CheckRun } from "../core/review.js";
import { inspectScope } from "../core/scope.js";
import { api, commentSchema } from "../github/read.js";
import { cardMetadata, type publisher, type Snapshot } from "./project.js";

function plain(value: string) {
  return value.replace(/\s+/g, " ").replace(/[\\`*_{}[\]()<>!#|~]/g, "\\$&");
}

const id = z.int().positive();
const time = z.iso.datetime();
const sha = z.string().regex(/^[0-9a-f]{40}$/);
const checkPage = z.object({
  total_count: z.int().nonnegative(),
  check_runs: z.array(z.object({
    id, name: z.string(), app: z.object({ id }), head_sha: sha, status: z.string(),
    conclusion: z.string().nullable(), html_url: z.url(),
  })),
});
const review = z.object({
  user: z.object({ id }), state: z.string(), submitted_at: time, commit_id: sha.nullable(),
});
const count = z.int().nonnegative();
const changes = z.object({
  html_url: z.url(), status: z.string(), total_commits: count,
  files: z.array(z.object({ filename: z.string(), additions: count, deletions: count })),
});
const file = z.object({ filename: z.string(), previous_filename: z.string().optional(), status: z.string() });
const details = z.object({
  id, body: z.string().nullable(), changed_files: z.int().nonnegative(), head: z.object({ sha }),
  requested_reviewers: z.array(z.object({ id })).default([]),
  created_at: time, draft: z.boolean(), state: z.string(),
});

export function latestChecks(root: string, head: string, read = api): CheckRun[] {
  const runs: CheckRun[] = [];
  for (let page = 1; ; page++) {
    const path = `${root}/commits/${head}/check-runs?filter=latest&per_page=100&page=${page}`;
    const data = checkPage.parse(read(path));
    for (const run of data.check_runs) {
      runs.push({
        id: run.id, appId: run.app.id, name: run.name, status: run.status, conclusion: run.conclusion,
        sha: run.head_sha, url: run.html_url,
      });
    }
    if (runs.length === data.total_count) return runs;
    if (!data.check_runs.length || runs.length > data.total_count) throw new Error("Incomplete checks");
  }
}

export function projectReview(
  repository: string,
  snapshot: Snapshot,
  pr: Pull,
  policy: Policy,
  publish: ReturnType<typeof publisher>,
  read = api,
) {
  const root = `repos/${repository}`;
  const path = `${root}/pulls/${pr.number}`;
  const url = `https://github.com/${repository}/pull/${pr.number}`;
  const comments = z.array(commentSchema).parse(read(`${root}/issues/${pr.number}/comments?per_page=100`, true));
  const { facts, invitation } = snapshot;
  const previous = findCard(comments, facts.issue);
  const metadata = cardMetadata(snapshot);
  if (facts.state === "retired" || pr.state !== "open") {
    if (previous) publish(pr.number, null, `${marker(metadata)}\n\nReview retired for #${facts.issue}.`, comments, facts.issue);
    return;
  }

  const data = details.parse(read(path));
  if (data.id !== pr.id || data.state !== "open") throw new Error("PR changed during review");
  const head = data.head.sha;
  const now = Date.now();
  const prior = previous?.data;
  const since = prior?.head_sha === head && prior.contract_hash === metadata.contract_hash &&
    prior.head_since && Date.parse(prior.head_since) <= now ? prior.head_since : new Date(now).toISOString();
  const prefix = marker({ ...metadata, head_sha: head, head_since: since });
  const files = data.changed_files > 3000 ? [] : z.array(file).parse(read(`${path}/files?per_page=100`, true));
  const paths = inspectScope(files, data.changed_files, true, facts.scope ? policy.scopes[facts.scope] : undefined);
  const reviews = z.array(review).parse(read(`${path}/reviews?per_page=100`, true));
  const latest = new Map<number, z.infer<typeof review>>();
  for (const item of reviews) {
    if (["CHANGES_REQUESTED", "APPROVED", "DISMISSED"].includes(item.state)) latest.set(item.user.id, item);
  }
  const outstanding = [...latest.values()].filter((item) => item.state === "CHANGES_REQUESTED");
  const ready = comments.findLast((entry) => entry.user.type === "User" && entry.created_at === entry.updated_at &&
    parseCommand("created", entry.user.type, entry.body)?.kind === "ready" &&
    (entry.user.id === pr.authorId || entry.user.id === facts.holder_id || snapshot.mayManage(entry.user)));
  const requested = new Set(data.requested_reviewers.map(user => user.id));
  const requestedChanges = outstanding.some(item =>
    !requested.has(item.user.id) && (!ready || item.submitted_at >= ready.created_at));
  const checks = assessChecks(policy.checks, head, policy.checks.length ? latestChecks(root, head, read) : []);
  const attention: string[] = [];
  if (facts.state === "changed" || facts.state === "attention") attention.push(facts.reason);
  if (!pr.supported) attention.push("Confirm the closing issue and target branch");
  if (paths.state === "attention") attention.push("Review the complete file list");
  let evidence;
  try {
    evidence = readEvidence(data.body ?? "", policy.evidence_heading);
  } catch {
    attention.push("Choose one evidence section");
  }
  const response = reviewQueue({
    managed: true, attention, primary: facts.primary_pr === pr.number,
    draft: data.draft, requestedChanges,
    authorInactiveMs: now - comments.reduce((time, comment) =>
      comment.user.id === pr.authorId ? Math.max(time, Date.parse(comment.created_at)) : time,
      Date.parse(outstanding.at(-1)?.submitted_at ?? data.created_at)),
    outside: paths.outside ?? [], evidence: !!evidence?.reports.length,
    checks, waitingMs: now - Date.parse(since),
  });
  const reviewed = reviews.at(-1)?.commit_id;
  let comparison;
  let summary;
  if (reviewed && reviewed !== head) {
    let link: string | null = null;
    try {
      const delta = changes.parse(read(`${root}/compare/${reviewed}...${head}`));
      link = delta.html_url;
      if (delta.status === "ahead") {
        const commits = delta.total_commits === 1 ? "1 commit" : delta.total_commits + " commits";
        summary = [
          `**Changes since review** · ${commits}${delta.files.length > 5 ? " · first 5 files" : ""}`,
          ...delta.files.slice(0, 5).map(file => `- ${plain(file.filename)} · +${file.additions} -${file.deletions}`),
        ].join("\n");
      }
    } catch {
      link = null;
    }
    comparison = reviewComparison(url, reviewed, head, link);
  }
  const signals = checks.map((check) => check.url
    ? `[${check.name}](${check.url}) ${check.signal}` : `${check.name} ${check.signal}`);
  const count = `${data.changed_files} ${data.changed_files === 1 ? "file" : "files"}`;
  const scope = paths.state === "unscoped" ? "No path scope configured" : `Scope: ${paths.state}`;
  const title = {
    review: "Ready for review", checking: "Waiting for CI", author: "Awaiting author",
    attention: "Maintainer input needed", retired: "Review retired",
  }[response.queue];
  const body = [
    prefix,
    `### ${title} · #${pr.number} → #${facts.issue} · revision ${facts.revision}`,
    facts.holder_login && `**Owner** · ${plain(facts.holder_login)}`,
    `**[Goal](https://github.com/${repository}/issues/${facts.issue}#issuecomment-${invitation.sourceId})** · ${plain(facts.goal)}`,
    facts.acceptance && "**Acceptance criteria**\n" + facts.acceptance.map((item) => "- " + plain(item)).join("\n"),
    `**Requested** · ${plain(facts.evidence)}`,
    `**Observed** · [${count} at ${head.slice(0, 7)}](${url}/files). ${scope}. ${signals.join(", ") || "CI not evaluated by Docket."}`,
    `**Review** · ${outstanding.length} outstanding change requests${outstanding.length && !requestedChanges ? " (response ready)" : ""} · [Diff](${url}/files) · [Checks](${url}/checks)`,
    `**[Contributor reports](${url})** · ${plain(evidence?.reports.join(" ").slice(0, 1500) ?? "") || "No observation supplied."}`,
    evidence?.limitations.length && "Reproduction has limitations. Review the contributor’s explanation.",
    summary,
    comparison && `[${comparison.text}](${comparison.url})`,
    `**Next** · ${plain(response.reasons.join(". "))}`,
    `**Reviewer decision** · ${plain(invitation.brief.review ?? [facts.goal, ...facts.exclude].join(" "))}`,
  ].filter(Boolean).join("\n\n");
  if (details.parse(read(path)).head.sha !== head) throw new Error("PR head changed during review");
  publish(pr.number, response.queue, body.replaceAll("@", "@\u200b"), comments, facts.issue);
}
