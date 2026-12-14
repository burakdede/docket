import { z } from "zod";
import { findCard, marker, type Metadata } from "../core/card.js";
import { api, commentSchema } from "../github/read.js";
import type { publisher, Snapshot } from "./project.js";

function retired(metadata: Metadata, date: string) {
  return `${marker({ ...metadata, holder_id: null, expires_at: null, claim_id: undefined,
    primary_id: null, primary_pr: null, author_id: null, linked_prs: [] })}\n\nReview retired on ${date}. Confirm the current invitation and closing link before starting.`;
}

export function repair(repository: string, issue: number, snapshot: Snapshot | undefined,
  publish: ReturnType<typeof publisher>, read = api) {
  const root = `repos/${repository}/issues`;
  const comments = (number: number) => z.array(commentSchema).parse(read(`${root}/${number}/comments?per_page=100`, true));
  const history = snapshot?.comments ?? comments(issue);
  const old = findCard(history, issue);
  if (!old) return;
  const date = new Date().toISOString().slice(0, 10);
  const linked = old.data.linked_prs ?? (old.data.primary_pr ? [old.data.primary_pr] : []);
  for (const number of linked) {
    if (snapshot?.pulls.some((pr) => pr.number === number)) continue;
    const thread = comments(number);
    const previous = findCard(thread, issue);
    if (!previous) continue;
    const item = z.object({ pull_request: z.object({}) }).parse(read(`${root}/${number}`));
    if (item.pull_request) publish(number, null, retired(previous.data, date), thread, issue);
  }
  if (!snapshot) publish(issue, null, retired(old.data, date), history, issue);
}
