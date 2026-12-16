import { z } from "zod";
import type { Policy } from "../core/policy.js";
import type { CheckResult } from "../core/review.js";
import { api } from "./read.js";

const id = z.int().positive();
const sha = z.string().regex(/^[0-9a-f]{40}$/);
const checkPage = z.object({
  total_count: z.int().nonnegative(),
  check_runs: z.array(z.object({
    id, name: z.string(), app: z.object({ id }).nullish(), head_sha: sha, status: z.string(),
    conclusion: z.string().nullable(), html_url: z.url(),
  })),
});
export interface CheckRun {
  id: number;
  appId: number;
  name: string;
  sha: string;
  url: string;
  status: string;
  conclusion: string | null;
}

/** Consume GitHub's latest runs only. A matching name on a different app or commit is unrelated. */
export function assessChecks(checks: Policy["checks"], head: string, runs: CheckRun[]): CheckResult[] {
  return checks.map(({ app_id, name }) => {
    const matches = runs.filter((run) => run.appId === app_id && run.name === name && run.sha === head);
    const run = matches[0];
    if (!run) return { name, signal: "missing" };
    if (matches.length > 1) return { name, signal: "ambiguous" };
    let signal: CheckResult["signal"];
    if (run.status === "completed") signal = run.conclusion === "success" ? "passed" : "failed";
    else if (["queued", "in_progress"].includes(run.status)) signal = "running";
    else signal = "blocked";
    return { name, signal, url: run.url };
  });
}

export function latestChecks(root: string, head: string, read = api): CheckRun[] {
  const runs: CheckRun[] = [];
  const seen = new Set<number>();
  for (let page = 1; ; page++) {
    const path = `${root}/commits/${head}/check-runs?filter=latest&per_page=100&page=${page}`;
    const data = checkPage.parse(read(path));
    for (const run of data.check_runs) {
      if (seen.has(run.id)) throw new Error("Incomplete checks");
      seen.add(run.id);
      if (!run.app) continue;
      runs.push({
        id: run.id, appId: run.app.id, name: run.name, status: run.status, conclusion: run.conclusion,
        sha: run.head_sha, url: run.html_url,
      });
    }
    if (seen.size === data.total_count) return runs;
    if (!data.check_runs.length || seen.size > data.total_count) throw new Error("Incomplete checks");
  }
}

export function currentChecks(root: string, head: string, checks: Policy["checks"], read = api) {
  if (!checks.length) return [];
  try {
    return assessChecks(checks, head, latestChecks(root, head, read));
  } catch {
    return assessChecks(checks, head, []);
  }
}

export function outstandingReviews<T extends { user: { id: number }; state: string }>(reviews: T[]) {
  const latest = new Map<number, T>();
  for (const item of reviews) {
    if (["CHANGES_REQUESTED", "APPROVED", "DISMISSED"].includes(item.state)) latest.set(item.user.id, item);
  }
  return [...latest.values()].filter(item => item.state === "CHANGES_REQUESTED");
}
