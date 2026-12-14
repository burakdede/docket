import type { Policy } from "./policy.js";

export interface CheckRun {
  id: number;
  appId: number;
  name: string;
  sha: string;
  url: string;
  status: string;
  conclusion: string | null;
}

type Signal = "passed" | "failed" | "running" | "blocked" | "missing" | "ambiguous";
export interface CheckResult {
  name: string;
  signal: Signal;
  url?: string;
}

/** Consume GitHub's latest runs only. A matching name on a different app or commit is unrelated. */
export function assessChecks(checks: Policy["checks"], head: string, runs: CheckRun[]): CheckResult[] {
  return checks.map(({ app_id, name }) => {
    const matches = runs.filter((run) => run.appId === app_id && run.name === name && run.sha === head);
    const run = matches[0];
    if (!run) return { name, signal: "missing" };
    if (matches.length > 1) return { name, signal: "ambiguous" };
    let signal: Signal;
    if (run.status === "completed") signal = run.conclusion === "success" ? "passed" : "failed";
    else if (["queued", "in_progress"].includes(run.status)) signal = "running";
    else signal = "blocked";
    return { name, signal, url: run.url };
  });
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

export function reviewQueue(facts: ReviewFacts): { queue: Queue; reasons: string[] } {
  if (!facts.managed) return { queue: "retired", reasons: ["Invitation withdrawn or link removed"] };
  const attention = [...facts.attention];
  for (const check of facts.checks) {
    if (check.signal === "ambiguous") attention.push(`Confirm which ${check.name} run applies`);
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
    const stalled = facts.waitingMs >= 30 * 60000 && pending.some((check) => check.signal !== "running");
    return {
      queue: stalled ? "attention" : "checking",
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
