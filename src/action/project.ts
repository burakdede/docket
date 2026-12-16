import { spawnSync } from "node:child_process";
import { z } from "zod";
import { findCard, marker, type Metadata } from "../core/card.js";
import { markdownBrief } from "../core/decision.js";
import type { Comment } from "../core/history.js";
import { api, githubReader } from "../github/read.js";

export type Snapshot = NonNullable<ReturnType<ReturnType<typeof githubReader>["inspect"]>>;
export type Write = (path: string, method: "POST" | "PATCH" | "DELETE", body?: object) => void;

export class WriteError extends Error {}

export const write: Write = (path, method, body) => {
  const args = ["api", "--hostname", "github.com", "--method", method, path];
  if (body) args.push("--input", "-");
  const result = spawnSync("gh", args, { input: JSON.stringify(body), stdio: ["pipe", "ignore", "pipe"] });
  if (result.status !== 0) {
    const status = result.stderr?.toString().match(/HTTP \d{3}/)?.[0] ?? "no response";
    throw new WriteError(`${method} ${path} failed (${status})`);
  }
};

const owner = "Managed by Docket";
const statuses = new Set(["ask", "available", "owned", "paused", "attention", "author", "checking", "review"]);
const label = z.object({ name: z.string(), description: z.string().nullable() });

export function publisher(repository: string, read = api, send = write) {
  const root = `repos/${repository}`;
  const labels = z.array(label).parse(read(`${root}/labels?per_page=100`, true));
  const reserved = labels.filter((item) => item.name.startsWith("docket:") && statuses.has(item.name.slice(7)));
  if (reserved.some((item) => item.description !== owner)) throw new Error("Reserved label already in use");

  return function publish(target: number, status: string | null, body: string, comments: Comment[], issue: number) {
    const path = `${root}/issues/${target}`;
    const current = z.array(label).parse(read(`${path}/labels?per_page=100`, true));
    const existing = findCard(comments, issue);
    const desired = status ? `docket:${status}` : null;
    if (desired && !reserved.some((item) => item.name === desired)) {
      send(`${root}/labels`, "POST", { name: desired, color: "406485", description: owner });
      reserved.push({ name: desired, description: owner });
    }
    if (existing && existing.comment.body !== body) {
      send(`${root}/issues/comments/${existing.comment.id}`, "PATCH", { body });
    } else if (!existing && desired) {
      send(`${path}/comments`, "POST", { body });
    }
    for (const item of current) {
      if (item.description === owner && reserved.some((entry) => entry.name === item.name) && item.name !== desired) {
        send(`${path}/labels/${encodeURIComponent(item.name)}`, "DELETE");
      }
    }
    if (desired && !current.some((item) => item.name === desired)) {
      send(`${path}/labels`, "POST", { labels: [desired] });
    }
    const after = z.array(label).parse(read(`${path}/labels?per_page=100`, true));
    const owned = after.filter((item) => reserved.some((entry) => entry.name === item.name));
    if (owned.length !== (desired ? 1 : 0) || owned.some((item) => item.name !== desired)) {
      throw new Error("Label update not confirmed");
    }
  };
}

export function cardMetadata(snapshot: Snapshot): Metadata {
  const { facts, invitation, ownership } = snapshot;
  return {
    version: 1, issue: facts.issue, source_id: invitation.sourceId, revision: facts.revision,
    linked_prs: snapshot.pulls.filter((pr) => pr.state === "open").map((pr) => pr.number),
    claim_id: ownership.grant?.claimId,
    through_claim: snapshot.throughClaim,
    pending_acceptance: invitation.changed,
    contract_hash: invitation.brief.digest, mode: facts.mode, holder_id: facts.holder_id,
    expires_at: facts.expires_at, primary_pr: facts.primary_pr, primary_id: ownership.binding?.id ?? null,
    author_id: ownership.binding?.authorId ?? null,
  };
}

export function projectIssue(snapshot: Snapshot, publish: ReturnType<typeof publisher>) {
  const { facts, comments } = snapshot;
  const previous = findCard(comments, facts.issue);
  const data = cardMetadata(snapshot);
  if (facts.state === "changed" && previous && previous.data.source_id >= data.source_id) {
    data.source_id = previous.data.source_id;
    data.contract_hash = previous.data.contract_hash;
  }
  const status = facts.state === "retired" ? null : facts.state === "changed" ? "attention"
    : facts.state === "bound" ? "owned" : facts.state;
  const title = {
    available: "Available for contribution", ask: "Propose an approach", owned: "Work in progress",
    bound: "Pull request linked", changed: "Brief changed", attention: "Maintainer input needed",
    paused: "Invitation paused", retired: "Invitation closed",
  }[facts.state];
  const action = facts.state === "available"
    ? `Comment \`/docket claim\` and wait for confirmation, or run \`docket grab ${snapshot.repository}#${facts.issue}\`. Claims last ${snapshot.claimHours} hours.`
    : facts.state === "ask" ? "Propose an approach and wait for assignment." : "";
  const { agentAccess, contributions } = snapshot;
  const rules = [
    !agentAccess.allowed && agentAccess.reason,
    contributions.description === "human" && "Write the PR description in your own words.",
    contributions.ai_disclosure === "required" && "Include the required AI disclosure in the PR template.",
  ].filter(Boolean).map(rule => "- " + rule).join("\n");
  const prefix = marker(data);
  const render = (time: string) => [
    prefix, `### ${title}`, rules && `**Project rules**\n${rules}`,
    markdownBrief({ ...facts, observed_at: time }), action,
    "Stop if the brief changes. Report checks, observations and remaining uncertainty.",
    agentAccess.allowed && [
      "<details><summary>Continue in Codex or Claude Code</summary>",
      ["```text", `Check https://github.com/${snapshot.repository}/issues/${facts.issue} for my account.`,
        "Verify the current brief, owner and existing PR. Tell me the next step.",
        "Wait for my approval before claiming or editing.", "```"].join("\n"),
      "</details>",
    ].join("\n\n"),
  ].filter(Boolean).join("\n\n").replaceAll("@", "@\u200b");
  const oldTime = previous?.comment.body.match(/Checked ([\dT:.Z-]+)/)?.[1];
  const body = oldTime && render(oldTime) === previous?.comment.body ? previous.comment.body : render(facts.observed_at);
  publish(facts.issue, status, body, comments, facts.issue);
}
