import { z } from "zod";
import { findCard } from "../core/card.js";
import { parseCommand } from "../core/invitation.js";
import type { githubReader } from "../github/read.js";

const event = z.object({
  action: z.literal("created"),
  issue: z.object({ number: z.int().positive(), pull_request: z.never().optional() }),
  comment: z.object({ id: z.int().positive(), user: z.object({ id: z.int().positive() }) }),
});

type Source = ReturnType<typeof githubReader>;

/** Called inside both the repository claim queue and the target issue queue. */
export function adjudicate(source: Source, number: number, payload: unknown) {
  const snapshot = source.inspect(number);
  const delivery = event.safeParse(payload);
  if (!snapshot || !delivery.success ||
      delivery.data.issue.number !== number) return snapshot;
  const { comment } = delivery.data;
  const card = findCard(snapshot.comments, number);
  const request = snapshot.comments.find((entry) => entry.id === comment.id);
  if (!card || card.data.contract_hash !== snapshot.invitation.brief.digest ||
      comment.id <= (card.data.through_claim ?? 0) || comment.id <= snapshot.invitation.sourceId ||
      !request || request.user.id !== comment.user.id || request.created_at !== request.updated_at ||
      parseCommand("created", request.user.type, request.body)?.kind !== "claim") return snapshot;

  snapshot.throughClaim = comment.id;
  if (snapshot.facts.state !== "available") return snapshot;
  let count = 0;
  for (const other of source.managedIssues()) {
    if (other === number) continue;
    const grant = source.inspect(other)?.ownership.grant;
    if (grant?.kind === "self" && grant.holder.id === request.user.id &&
        ++count >= source.policy.max_self_claims_per_user) return snapshot;
  }
  const confirmed = source.inspect(number, comment.id);
  if (!confirmed || confirmed.invitation.brief.digest !== snapshot.invitation.brief.digest ||
      confirmed.ownership.grant?.claimId !== comment.id || confirmed.facts.holder_id !== request.user.id) {
    return source.inspect(number);
  }
  confirmed.throughClaim = comment.id;
  return confirmed;
}
