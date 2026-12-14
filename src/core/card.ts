import { z } from "zod";
import type { Comment } from "./history.js";

const metadata = z.object({
  version: z.literal(1),
  issue: z.int().positive(),
  claim_id: z.int().positive().optional(),
  through_claim: z.int().nonnegative().optional(),
  source_id: z.int().positive(),
  pending_acceptance: z.boolean(),
  revision: z.int().positive(),
  contract_hash: z.string().regex(/^[0-9a-f]{64}$/),
  mode: z.enum(["select", "self"]),
  holder_id: z.int().positive().nullable(),
  expires_at: z.iso.datetime().nullable(),
  head_sha: z.string().regex(/^[0-9a-f]{40}$/).optional(),
  head_since: z.iso.datetime().optional(),
  linked_prs: z.array(z.int().positive()).max(1000).optional(),
  primary_pr: z.int().positive().nullable(),
  primary_id: z.int().positive().nullable(),
  author_id: z.int().positive().nullable(),
});
export type Metadata = z.infer<typeof metadata>;

export function marker(data: Metadata): string {
  return `<!-- docket:state ${JSON.stringify(metadata.parse(data))} -->`;
}

export function findCard(comments: Comment[], issue: number) {
  const matches = [];
  for (const comment of comments) {
    if (comment.user.id !== 41898282 || comment.user.type !== "Bot") continue;
    const match = /^<!-- docket:state (.+) -->$/.exec(comment.body.split("\n")[0]!);
    if (!match) continue;
    let data;
    try {
      data = metadata.parse(JSON.parse(match[1]!));
    } catch {
      continue;
    }
    if (data.issue === issue) matches.push({ comment, data });
  }
  if (matches.length > 1) throw new Error("Conflicting status comments");
  return matches[0];
}
