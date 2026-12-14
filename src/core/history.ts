import { buildBrief, parseCommand } from "./invitation.js";
import { nativeGrant, type Grant, type Person } from "./ownership.js";
import type { Policy } from "./policy.js";

export interface Comment {
  id: number;
  user: Person & { type: string };
  body: string;
  created_at: string;
  updated_at: string;
}

export interface Invitation {
  sourceId: number;
  revision: number;
  opened: number;
  brief: ReturnType<typeof buildBrief>;
  changed: boolean;
  paused: boolean;
  retired: boolean;
  grant: Grant | null;
  confirmedPrimary?: number;
  confirmedAt?: number;
}

export interface History {
  title: string;
  body: string | null;
  closedAt: number;
  comments: Comment[];
  policy: Policy;
  mayManage: (actor: Person) => boolean;
  participant: (login: string) => Person | undefined;
  assigned: Grant | null;
  claimId?: number;
  boundHolder?: number;
}

/** Rebuild from current human comments. Workflow output can suspend a decision but never grant access. */
export function replay(history: History): Invitation | undefined {
  let state: Invitation | undefined;
  const comments = [...history.comments].sort((a, b) => a.id - b.id);
  const seen = new Set<number>();
  for (const comment of comments) {
    if (seen.has(comment.id)) continue;
    seen.add(comment.id);
    const command = parseCommand("created", comment.user.type, comment.body);
    const at = Date.parse(comment.created_at);
    if (!command || comment.created_at !== comment.updated_at || at <= history.closedAt) continue;
    const actor = comment.user;
    if (command.kind === "claim" || command.kind === "renew") {
      if (!state || state.retired) continue;
      const term = history.policy.self_claim_hours * 3600000;
      const grant = state.grant;
      if (command.kind === "claim" && comment.id === history.claimId && !grant &&
          !state.paused && state.brief.mode === "self") {
        state.grant = { kind: "self", holder: actor, since: at, expires: at + term,
          renewed: false, claimId: comment.id };
      }
      if (command.kind === "renew" && grant?.kind === "self" && grant.holder.id === actor.id &&
          !grant.renewed && grant.expires && at < grant.expires && !state.confirmedPrimary &&
          history.boundHolder !== actor.id) {
        grant.expires += term;
        grant.renewed = true;
      }
      continue;
    }
    if (command.kind === "accept") {
      if (state?.grant?.holder.id === actor.id) state.changed = false;
      continue;
    }
    if (command.kind === "release" && state?.grant?.holder.id === actor.id && !state.confirmedPrimary && history.boundHolder !== actor.id) {
      if (state.grant.kind !== "native") state.grant = null;
      continue;
    }
    if (command.kind === "ready" || !history.mayManage(actor)) continue;
    if (command.kind === "open") {
      const brief = buildBrief(command, history, history.policy);
      const prior: Invitation | undefined = state;
      const active = prior && !prior.retired;
      const changed = active && prior.brief.digest !== brief.digest;
      const grant: Grant | null = active ? prior.grant : history.assigned;
      state = {
        sourceId: comment.id,
        opened: active ? prior.opened : at,
        revision: (prior?.revision ?? 0) + (active && !changed ? 0 : 1),
        brief,
        changed: !!(grant && (changed || (active && prior.changed))),
        paused: active ? prior.paused : false,
        retired: false,
        grant,
        confirmedPrimary: active ? prior.confirmedPrimary : undefined,
        confirmedAt: active ? prior.confirmedAt : undefined,
      };
      continue;
    }
    if (!state || state.retired) continue;
    switch (command.kind) {
      case "withdraw":
        state.retired = true;
        break;
      case "pause":
      case "resume":
        state.paused = command.kind === "pause";
        break;
      case "assign": {
        const holder = history.participant(command.login);
        if (!holder || state.grant || state.paused) break;
        state.grant = { ...nativeGrant(holder, at), kind: "select" };
        break;
      }
      case "primary":
        if (state.grant && !state.changed && at >= state.grant.since) {
          state.confirmedPrimary = command.number;
          state.confirmedAt = at;
        }
        break;
      case "release":
        if (command.reason && state.grant?.kind !== "native") {
          state.grant = null;
          state.confirmedPrimary = undefined;
        }
    }
  }
  return state;
}
