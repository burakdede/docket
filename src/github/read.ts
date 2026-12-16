import { spawnSync } from "node:child_process";
import { z } from "zod";
import { parseCommand } from "../core/invitation.js";
import { findCard } from "../core/card.js";
import { describeIssue } from "../core/decision.js";
import { replay, type Comment } from "../core/history.js";
import { nativeGrant, resolveOwnership, type Pull } from "../core/ownership.js";
import { evaluateAccess, parsePolicy } from "../core/policy.js";
import { relationships } from "./relationships.js";

export function api(path: string, paginate = false): unknown {
  const args = ["api", "--hostname", "github.com", "--method", "GET", path];
  if (paginate) args.push("--paginate", "--slurp");
  const result = spawnSync("gh", args, {
    encoding: "utf8", maxBuffer: 16 * 1024 * 1024,
  });
  if (result.status !== 0) throw new Error("GitHub request failed");
  if (!result.stdout) return null;
  const data = JSON.parse(result.stdout);
  return paginate ? z.array(z.array(z.unknown())).parse(data).flat() : data;
}

const id = z.int().positive();
const person = z.object({ id, login: z.string().regex(/^[\w.\[\]-]+$/), type: z.string() });
const timestamp = z.iso.datetime();
export const commentSchema = z.object({ id, body: z.string(), user: person, created_at: timestamp, updated_at: timestamp });
const issue = z.object({
  title: z.string(), body: z.string().nullable(), state: z.enum(["open", "closed"]),
  labels: z.array(z.object({ name: z.string() })).optional(),
  assignees: z.array(person), pull_request: z.never().optional(),
});
const event = z.object({ event: z.string(), created_at: timestamp, assignee: person.nullish() });
const pull = z.object({
  id, number: id, user: person, created_at: timestamp, state: z.enum(["open", "closed"]),
  draft: z.boolean(), merged: z.boolean(), base: z.object({ ref: z.string() }),
});

export function githubReader(repository: string, request = api, links: Omit<ReturnType<typeof relationships>, "openThreads"> = relationships(repository)) {
  const root = `repos/${repository}`;
  const meta = z.object({ id, private: z.literal(false), default_branch: z.string() }).parse(request(root));
  const directory = z.object({
    truncated: z.literal(false), tree: z.array(z.object({ path: z.string(), sha: z.string() })),
  });
  const tree = directory.parse(request(`${root}/git/trees/${encodeURIComponent(meta.default_branch)}`));
  const github = tree.tree.find((entry) => entry.path === ".github");
  const files = github ? directory.parse(request(`${root}/git/trees/${github.sha}`)).tree : [];
  const file = files.find((entry) => entry.path === "docket.yml");
  const blob = file && z.object({ content: z.string(), encoding: z.literal("base64") })
    .parse(request(`${root}/git/blobs/${file.sha}`));
  const policy = parsePolicy(blob && Buffer.from(blob.content, "base64").toString("utf8"));
  const permissions = new Map<number, boolean>();

  function mayManage(actor: { id: number; login: string }) {
    if (!permissions.has(actor.id)) {
      const result = z.object({ user: person, permission: z.string() })
        .parse(request(`${root}/collaborators/${actor.login}/permission`));
      permissions.set(actor.id, result.user.id === actor.id && ["admin", "maintain", "write"].includes(result.permission));
    }
    return permissions.get(actor.id)!;
  }

  function inspect(number: number, approvedClaim?: number) {
    const observedAt = Date.now();
    const path = `${root}/issues/${id.parse(number)}`;
    const current = issue.parse(request(path));
    const comments: Comment[] = z.array(commentSchema).parse(request(`${path}/comments?per_page=100`, true));
    const events = z.array(event).parse(request(`${path}/events?per_page=100`, true));
    const closed = events.filter((entry) => entry.event === "closed").at(-1);
    const humans = current.assignees.filter((user) => user.type === "User");
    const delegates = current.assignees.filter((user) => user.type === "Bot");
    const lastHuman = events.findLast((event) => event.event === "assigned" && event.assignee?.type === "User");
    const delegate = delegates.length === 1 ? delegates[0] : undefined;
    const handoff = delegate && events.findLast((event) =>
      event.event === "assigned" && event.assignee?.id === delegate.id);
    const sponsor = handoff && lastHuman && handoff.created_at >= lastHuman.created_at ? lastHuman.assignee : null;
    const holder = humans[0] ?? sponsor;
    const assignment = events.filter((entry) => entry.event === "assigned" && entry.assignee?.id === holder?.id).at(-1);
    const previous = findCard(comments, number)?.data;
    const invitation = replay({
      claimId: approvedClaim ?? previous?.claim_id,
      boundHolder: previous?.primary_id ? previous.holder_id ?? undefined : undefined,
      ...current, comments, policy, mayManage,
      closedAt: closed ? Date.parse(closed.created_at) : 0,
      assigned: holder ? nativeGrant(holder, assignment ? Date.parse(assignment.created_at) : observedAt) : null,
      participant: (login) => comments.find(({ user }) =>
        user.type === "User" && user.login.toLowerCase() === login.toLowerCase())?.user,
    });
    if (!invitation) return;
    const pulls: Pull[] = links.relatedPulls(number).map((pr) => {
      const data = pull.parse(request(`${root}/pulls/${pr}`));
      const targets = links.closingIssues(pr);
      const target = targets[0];
      return {
        id: data.id, number: data.number, authorId: data.user.id, created: Date.parse(data.created_at),
        draft: data.draft, hosted: data.user.type !== "User",
        state: data.merged ? "merged" : data.state,
        supported: data.base.ref === meta.default_branch && targets.length === 1 &&
          target?.number === number && target.repository.nameWithOwner.toLowerCase() === repository.toLowerCase(),
      };
    });
    if (previous) {
      const republished = invitation.sourceId > previous.source_id;
      const different = previous.contract_hash !== invitation.brief.digest;
      const requiresAcceptance = republished ? different : previous.pending_acceptance;
      const accepted = comments.some((entry) => entry.id > invitation.sourceId &&
        entry.user.id === invitation.grant?.holder.id && entry.created_at === entry.updated_at &&
        parseCommand("created", entry.user.type, entry.body)?.kind === "accept");
      invitation.revision = Math.max(invitation.revision, previous.revision + (republished && different ? 1 : 0));
      if (previous.source_id > invitation.sourceId || (!republished && different) ||
          (requiresAcceptance && invitation.grant && !accepted)) invitation.changed = true;
    }
    const choice = pulls.find((pull) => pull.number === invitation.confirmedPrimary);
    const confirmed = !!choice?.hosted && !!invitation.confirmedAt &&
      choice.created <= invitation.confirmedAt && (!delegate || choice.authorId === delegate.id) &&
      (!previous?.primary_id || previous.primary_pr !== choice.number ||
        (previous.primary_id === choice.id && previous.author_id === choice.authorId));
    if (choice?.hosted && !confirmed) invitation.confirmedPrimary = undefined;
    if (!humans.length && sponsor && confirmed && invitation.grant?.holder.id === sponsor.id) {
      invitation.grant.kind = "select";
    }
    const grant = invitation.grant;
    const primary = previous && pulls.find((pr) => pr.id === previous.primary_id &&
      pr.number === previous.primary_pr && pr.authorId === previous.author_id);
    const binding = primary && grant && grant.holder.id === previous?.holder_id &&
      (invitation.confirmedPrimary === primary.number ||
        (!primary.hosted && primary.authorId === grant.holder.id &&
          primary.created >= Math.max(invitation.opened, grant.since)))
      ? { id: primary.id, authorId: primary.authorId, sponsorId: grant.holder.id } : null;
    const ownership = resolveOwnership({
      ...invitation, assignees: humans, mode: invitation.brief.mode, pulls, now: Date.now(),
      current: Date.now() - observedAt <= 60_000 && (humans.length === current.assignees.length ||
        (confirmed && humans.length + 1 === current.assignees.length && !!delegate)),
      retired: invitation.retired || current.state === "closed", binding,
    });
    const labels = current.labels?.map(label => label.name);
    const facts = describeIssue({
      ...invitation, number, labels: labels?.filter(name => !name.startsWith("docket:")),
      repositoryId: meta.id, ownership, pulls, observedAt,
    });
    return {
      repository, claimHours: policy.self_claim_hours, facts, invitation, comments, pulls, ownership, mayManage,
      throughClaim: previous?.through_claim ?? 0, contributions: policy.contributions,
      agentAccess: evaluateAccess(labels, "agent", policy.agents.exclude_labels),
    };
  }

  return { inspect, policy, defaultBranch: meta.default_branch, managedIssues: links.managedIssues };
}
