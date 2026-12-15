import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
export const sha = z.string().regex(/^[a-f0-9]{40}$/);
const context = z.object({
  pr: z.object({ number: z.int().positive(), head: sha, branch: z.string() }).optional(),
  issue: z.string(), base: sha, actor: z.int().positive(), repo: z.int().positive(),
  revision: z.int().positive(), digest: z.string(), agent: z.enum(["codex", "claude"]).optional(),
});
export type Context = z.infer<typeof context>;
export const receipt = context.extend({
  tree: sha, commit: sha, head: sha, evidence: z.string(), policy: z.string(),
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
  writeFileSync(path, JSON.stringify(context.parse({ ...input, agent: input.agent ?? prior?.agent })), { mode: 0o600 });
}

export function workspace(cwd: string) {
  const path = file(cwd, "work");
  return existsSync(path) ? context.parse(JSON.parse(readFileSync(path, "utf8"))) : undefined;
}
