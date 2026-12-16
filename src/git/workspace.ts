import { inspectScope } from "../core/scope.js";
import type { runAllGates } from "../gate/runner.js";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
export const sha = z.string().regex(/^[a-f0-9]{40}$/);
const context = z.object({
  pr: z.object({ number: z.int().positive(), head: sha, branch: z.string() }).optional(),
  issue: z.string(), base: sha, actor: z.int().positive(), repo: z.int().positive(),
  assisted: z.boolean().optional(),
  revision: z.int().positive(), digest: z.string(), agent: z.enum(["codex", "claude"]).optional(),
});
export type Context = z.infer<typeof context>;
export const receipt = context.extend({
  tree: sha, commit: sha, head: sha, evidence: z.string(), policy: z.string(),
  agentDraft: z.boolean().optional(),
  unchecked: z.array(z.string()).optional(),
  commands: z.array(z.string()).default([]),
});

export function git(cwd: string, ...args: string[]) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe", maxBuffer: 32 * 1024 * 1024 });
}

export function file(cwd: string, name: string) {
  return join(git(cwd, "rev-parse", "--absolute-git-dir").trimEnd(), "docket-" + name + ".json");
}

export function remember(cwd: string, input: Context) {
  const path = file(cwd, "work");
  const prior = existsSync(path) ? context.parse(JSON.parse(readFileSync(path, "utf8"))) : undefined;
  if (prior && (prior.repo !== input.repo || prior.actor !== input.actor || prior.issue !== input.issue)) {
    throw new Error("Different workspace identity");
  }
  const work = context.parse({ ...input, agent: input.agent ?? prior?.agent, assisted: prior?.assisted || input.assisted });
  writeFileSync(path, JSON.stringify(work), { mode: 0o600 });
  return work;
}

export function workspace(cwd: string) {
  const path = file(cwd, "work");
  return existsSync(path) ? context.parse(JSON.parse(readFileSync(path, "utf8"))) : undefined;
}

export function recordVerification(
  cwd: string, work: Context, scope: Parameters<typeof inspectScope>[3],
  report: ReturnType<typeof runAllGates>, agentDraft = false,
) {
  const result = inspectScope(report.paths.map((filename) => ({ filename, status: "changed" })),
    report.paths.length, true, scope);
  if (result.state === "outside" || result.state === "attention") {
    report.passed = false;
    report.violations.push({ rule: "scope", message: result.outside?.join(", ") || "Check the complete file list." });
  }
  const path = file(cwd, "verified");
  writeFileSync(path, JSON.stringify(report.passed ? {
    ...work, commit: report.candidate_commit, tree: report.candidate_tree, head: report.head_sha,
    evidence: report.evidence ?? "", agentDraft, policy: report.policy_digest,
    unchecked: report.unchecked, commands: report.command_results.map(result => result.command),
  } : null), { mode: 0o600 });
  return { ...report, scope: result, contract_hash: work.digest };
}
