type Signal = "passed" | "failed" | "running" | "blocked" | "missing" | "ambiguous";
export interface CheckResult {
  name: string;
  signal: Signal;
  url?: string;
}

export interface ReviewFacts {
  managed: boolean;
  attention: string[];
  primary: boolean;
  draft: boolean;
  requestedChanges: boolean;
  authorInactiveMs: number;
  outside: string[];
  evidence: boolean;
  checks: CheckResult[];
  waitingMs: number;
}

export type Queue = "retired" | "attention" | "author" | "checking" | "review";

const actors = {
  retired: "none", attention: "maintainer", author: "author", checking: "provider", review: "reviewer",
} as const;

export function reviewQueue(facts: ReviewFacts) {
  const decision = decide(facts);
  return {
    ...decision, nextActor: actors[decision.queue],
    report: { source: facts.evidence ? "contributor" : "missing", freshness: "unknown" },
    checks: facts.checks,
  } as const;
}

function decide(facts: ReviewFacts): { queue: Queue; reasons: string[] } {
  if (!facts.managed) return { queue: "retired", reasons: ["Invitation withdrawn or link removed"] };
  const attention = [...facts.attention];
  for (const check of facts.checks) {
    if (check.signal === "ambiguous") attention.push(`Confirm which ${check.name} run applies`);
    if (facts.waitingMs >= 30 * 60000 && (check.signal === "missing" || check.signal === "blocked")) {
      attention.push(`Confirm why ${check.name} is ${check.signal}`);
    }
  }
  if (facts.requestedChanges && facts.authorInactiveMs >= 14 * 86400000) {
    attention.push("Check whether the author can continue");
  }
  if (attention.length) return { queue: "attention", reasons: attention };

  const reasons: string[] = [];
  if (!facts.primary) reasons.push("Confirm ownership and the primary PR");
  if (facts.draft) reasons.push("Mark this PR ready for review when finished");
  if (facts.requestedChanges) reasons.push("Respond to the requested changes");
  if (facts.outside.length) reasons.push(`Resolve paths outside scope: ${facts.outside.join(", ")}`);
  if (!facts.evidence) reasons.push("Report the requested observation or explain the limitation");
  for (const check of facts.checks) {
    if (check.signal === "failed") reasons.push(`Resolve ${check.name}`);
  }
  if (reasons.length) return { queue: "author", reasons };

  const pending = facts.checks.filter((check) => check.signal !== "passed");
  if (pending.length) {
    return {
      queue: "checking",
      reasons: pending.map((check) => `${check.name} is ${check.signal}`),
    };
  }
  return { queue: "review", reasons: ["Review the diff and the reported evidence"] };
}

export function reviewComparison(url: string, reviewed: string, head: string, comparisonUrl: string | null) {
  if (!comparisonUrl) return { url: `${url}/files`, text: "Earlier comparison unavailable. Review the full diff." };
  return {
    url: comparisonUrl,
    text: `Compare ${reviewed.slice(0, 7)} to ${head.slice(0, 7)}`,
  };
}
