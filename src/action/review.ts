import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { parseCommand } from "../core/invitation.js";
import { findCard, marker } from "../core/card.js";
import { readEvidence } from "../core/evidence.js";
import type { Pull } from "../core/ownership.js";
import type { Policy } from "../core/policy.js";
import { reviewComparison, reviewQueue } from "../core/review.js";
import { inspectScope } from "../core/scope.js";
import { currentChecks, outstandingReviews } from "../github/review.js";
import { api, commentSchema } from "../github/read.js";
import { cardMetadata, type publisher, type Snapshot } from "./project.js";

function plain(value: string, limit = 180) {
  const clean = value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, " ")
    .replace(/\s+/g, " ").trim();
  const excerpt = clean.length > limit ? clean.slice(0, limit) + "…" : clean;
  return excerpt.replace(/&/g, "&amp;").replace(/[\\`*_{}[\]()<>!#|~]/g, "\\$&").replaceAll("@", "@\u200b");
}

const id = z.int().positive();
const time = z.iso.datetime();
const sha = z.string().regex(/^[0-9a-f]{40}$/);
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

export function projectReview(
  repository: string,
  snapshot: Snapshot,
  pr: Pull,
  policy: Policy,
  publish: ReturnType<typeof publisher>,
  read = api,
  now = Date.now(),
  refresh?: () => Snapshot | null | undefined,
) {
  const root = `repos/${repository}`;
  const path = `${root}/pulls/${pr.number}`;
  const url = `https://github.com/${repository}/pull/${pr.number}`;
  const readComments = () => z.array(commentSchema).parse(read(`${root}/issues/${pr.number}/comments?per_page=100`, true));
  const comments = readComments();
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
  const prior = previous?.data;
  const since = prior?.head_sha === head && prior.contract_hash === metadata.contract_hash &&
    prior.head_since && Date.parse(prior.head_since) <= now ? prior.head_since : new Date(now).toISOString();
  const prefix = marker({ ...metadata, head_sha: head, head_since: since });
  let files: z.infer<typeof file>[] = [];
  let complete = data.changed_files <= 3000;
  if (complete) {
    try {
      files = z.array(file).parse(read(`${path}/files?per_page=100`, true));
    } catch {
      complete = false;
    }
  }
  const paths = inspectScope(files, data.changed_files, complete, facts.scope ? policy.scopes[facts.scope] : undefined);
  const readReviews = () => z.array(review).parse(read(`${path}/reviews?per_page=100`, true));
  const reviews = readReviews();
  const outstanding = outstandingReviews(reviews);
  const ready = comments.findLast((entry) => entry.user.type === "User" && entry.created_at === entry.updated_at &&
    parseCommand("created", entry.user.type, entry.body)?.kind === "ready" &&
    (entry.user.id === pr.authorId || entry.user.id === facts.holder_id || snapshot.mayManage(entry.user)));
  const requested = new Set(data.requested_reviewers.map(user => user.id));
  const requestedChanges = outstanding.some(item =>
    !requested.has(item.user.id) && (!ready || item.submitted_at >= ready.created_at));
  const checks = currentChecks(root, head, policy.checks, read);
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
      outstanding.reduce((time, item) => Math.max(time, Date.parse(item.submitted_at)), Date.parse(data.created_at))),
    outside: paths.outside ?? [], evidence: !!evidence?.reports.length,
    checks, waitingMs: now - Date.parse(since),
  });
  const reviewed = reviews.findLast(item => item.commit_id && item.state !== "PENDING")?.commit_id;
  let comparison;
  let summary;
  if (reviewed && reviewed !== head) {
    let link: string | null = null;
    try {
      const delta = changes.parse(read(`${root}/compare/${reviewed}...${head}`));
      if (delta.status === "ahead") {
        link = `https://github.com/${repository}/compare/${reviewed}...${head}`;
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
  const signals = checks.slice(0, 5).map(check => {
    const name = plain(check.name, 50);
    const safe = check.url && check.url.length <= 512 && check.url.startsWith("https://github.com/") && !/[()<>\\\s]/.test(check.url);
    return safe ? `[${name}](${check.url}) ${check.signal}` : `${name} ${check.signal}`;
  });
  if (checks.length > 5) signals.push(`+${checks.length - 5} more`);
  const count = `${data.changed_files} ${data.changed_files === 1 ? "file" : "files"}`;
  const scope = paths.state === "unscoped" ? "No path scope configured" : `Scope: ${paths.state}`;
  const title = {
    review: "Ready for review", checking: "Waiting for CI", author: "Awaiting author",
    attention: "Maintainer input needed", retired: "Review retired",
  }[response.queue];
  const reports = evidence?.reports.join(" ") ?? "";
  const limits = evidence?.limitations.join(" ") ?? "";
  const invitationUrl = `https://github.com/${repository}/issues/${facts.issue}#issuecomment-${invitation.sourceId}`;
  const question = invitation.brief.review ?? [facts.goal, ...facts.exclude].join(" ");
  const names = files.slice(0, 3).map(file => plain(file.filename, 45)).join(", ");
  const links = [
    `[Diff](${url}/files)`, `[Checks](${url}/checks)`,
    comparison && `[${comparison.text}](${comparison.url})`, `[Invitation](${invitationUrl})`,
  ].filter(Boolean);
  const overview = [
    response.queue !== "review" && `**Next · ${response.nextActor}** — ${plain(response.reasons.join(". "), 400)}`,
    `**Goal** — ${plain(facts.goal)}`,
    `**Changed** — ${count} at ${head.slice(0, 7)} · ${scope}${names ? " · " + names : ""}`,
    `**Requested** — ${plain(facts.evidence)}`,
    reports ? `**Contributor reports** (freshness ${response.report.freshness}) — ${plain(reports)}` : "**Contributor report** — No observation supplied.",
    limits && `**Reported limitations** — ${plain(limits, 280)}`,
    `**GitHub CI** — ${signals.join(", ") || "CI not evaluated by Docket."}`,
    `**Reviewer decides** — ${plain(question)}`,
    outstanding.length && `**Changes requested** — ${outstanding.length} outstanding${requestedChanges ? "" : " · response ready"}`,
  ].filter(Boolean).join("\n");
  const body = [
    prefix,
    `### ${title} · PR #${pr.number} → #${facts.issue}`,
    overview,
    links.join(" · "),
    "<details><summary>Criteria, contributor report and review history</summary>",
    `Revision ${facts.revision}` + (facts.holder_login ? " · Owner " + plain(facts.holder_login) : ""),
    facts.acceptance?.length && "**Acceptance criteria**\n" + facts.acceptance.slice(0, 20).map(item => "- " + plain(item, 400)).join("\n"),
    reports && `**[Contributor statements](${url})** — ${plain(reports, 3000)}`,
    reviewed && "Reviewed commit " + reviewed,
    ...reviews.slice(-5).map(item => plain(item.state) + " · " + (item.commit_id?.slice(0, 7) ?? "commit unavailable")),
    summary,
    "</details>",
  ].filter(Boolean).join("\n\n");
  if (refresh) {
    const live = refresh();
    if (!live || live.facts.state !== facts.state || live.facts.revision !== facts.revision || live.facts.primary_pr !== facts.primary_pr ||
        live.facts.holder_id !== facts.holder_id || live.invitation.brief.digest !== invitation.brief.digest ||
        !isDeepStrictEqual(live.pulls, snapshot.pulls)) throw new Error("Invitation changed during review");
  }
  if (!isDeepStrictEqual(readComments(), comments) || !isDeepStrictEqual(readReviews(), reviews) ||
      !isDeepStrictEqual(currentChecks(root, head, policy.checks, read), checks) ||
      !isDeepStrictEqual(details.parse(read(path)), data)) throw new Error("PR changed during review");
  publish(pr.number, response.queue, body, comments, facts.issue);
}
