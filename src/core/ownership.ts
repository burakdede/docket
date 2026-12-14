export interface Person {
  id: number;
  login: string;
}

export interface Grant {
  holder: Person;
  kind: "native" | "select" | "self";
  since: number;
  expires: number | null;
  renewed: boolean;
  claimId?: number;
}

export interface Pull {
  id: number;
  number: number;
  authorId: number;
  created: number;
  state: "open" | "closed" | "merged";
  draft: boolean;
  supported: boolean;
  hosted: boolean;
}

export interface Binding {
  id: number;
  authorId: number;
  sponsorId: number;
}

export interface OwnershipFacts {
  mode: "select" | "self";
  opened: number;
  now: number;
  current: boolean;
  retired: boolean;
  paused: boolean;
  changed: boolean;
  assignees: Person[];
  grant: Grant | null;
  binding: Binding | null;
  pulls: Pull[];
  confirmedPrimary?: number;
}

export type IssueState = "ask" | "available" | "owned" | "bound" | "changed" | "paused" | "attention" | "retired";

export function nativeGrant(holder: Person, since: number): Grant {
  return { holder, kind: "native", since, expires: null, renewed: false };
}

/** Consume refreshed GitHub facts. A comment marker by itself cannot supply a grant or binding. */
export function resolveOwnership(facts: OwnershipFacts) {
  let { grant, binding } = facts;
  const result = (state: IssueState, reason: string) => ({ state, reason, grant, binding });
  const attention = (reason: string) => result("attention", reason);
  if (!facts.current) return attention("GitHub state unavailable");
  if (facts.retired) return result("retired", "Invitation closed");

  const assigned = facts.assignees[0];
  const open = facts.pulls.filter((pull) => pull.state === "open");
  const bound = facts.pulls.find((pull) => pull.id === binding?.id);
  if (binding) {
    if (!bound || bound.authorId !== binding.authorId || binding.sponsorId !== grant?.holder.id) {
      return attention("Confirm the primary PR and sponsor");
    }
    if (bound.state === "merged") return result("retired", "Primary PR merged");
    if (bound.state === "closed") {
      grant = null;
      binding = null;
      if (open.length || assigned) return attention("Resolve remaining work before reopening");
    }
  }

  if (facts.assignees.length > 1) return attention("Choose one human assignee");
  if (grant?.kind === "native" && !assigned && !binding) grant = null;
  if (assigned && grant && grant.holder.id !== assigned.id) return attention("Conflicting owners");
  if (!grant && assigned) grant = nativeGrant(assigned, facts.now);
  if (facts.changed) return result("changed", "Confirm the current brief");
  if (open.some((pull) => !pull.supported)) return attention("Check closing links and base branch");

  if (facts.confirmedPrimary !== undefined) {
    const chosen = open.find((pull) => pull.number === facts.confirmedPrimary);
    if (!chosen || !grant || (!chosen.hosted && chosen.authorId !== grant.holder.id)) {
      return attention("Select a matching PR or confirm the hosted provider");
    }
    binding = { id: chosen.id, authorId: chosen.authorId, sponsorId: grant.holder.id };
  }

  if (grant && !binding) {
    const { holder, since, expires } = grant;
    const eligible = open.filter((pull) =>
      !pull.hosted && pull.authorId === holder.id && pull.created >= Math.max(facts.opened, since) &&
      (expires === null || pull.created < expires)
    );
    eligible.sort((a, b) => a.created - b.created || a.number - b.number);
    const first = eligible[0];
    if (first) binding = { id: first.id, authorId: first.authorId, sponsorId: holder.id };
  }
  if (grant && binding) {
    grant = { ...grant, expires: null };
    return result("bound", "Continue the primary PR");
  }
  if (grant?.expires != null && facts.now >= grant.expires) grant = null;
  if (open.length) return attention("Review existing work before starting");
  if (grant) return result("owned", grant.kind);
  if (facts.paused) return result("paused", "New starts paused");
  return facts.mode === "self" ? result("available", "Request a claim") : result("ask", "Propose an approach");
}

export type Ownership = ReturnType<typeof resolveOwnership>;
