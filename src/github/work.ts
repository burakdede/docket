import { execFileSync } from "node:child_process";
import { setTimeout } from "node:timers/promises";
import { z } from "zod";
import { compileTaskPrompt, runAgent, type SupportedAgent } from "../agent/adapters.js";
import { markdownBrief, nextAction } from "../core/decision.js";
import { runAllGates } from "../gate/runner.js";
import { remember } from "../git/workspace.js";
import { prepareIssueWorktree } from "../git/worktree.js";
import { parseIssueUrl } from "./lease.js";
import { primary, resumeWorkspace, reviewContext } from "./resume.js";
import { api, githubReader } from "./read.js";

const viewer = z.object({ id: z.int().positive(), login: z.string().regex(/^[\w-]+$/) });
export function coordinates(input: string) {
  const { owner, repo, issueNumber } = parseIssueUrl(input);
  if (!/^[\w-]+$/.test(owner) || !/^[\w.-]+$/.test(repo) || /^\.{1,2}$/.test(repo) ||
      !Number.isSafeInteger(issueNumber) || issueNumber <= 0) throw new Error("Invalid issue");
  return { owner, repo, issueNumber, repository: owner + "/" + repo };
}

type Target = ReturnType<typeof coordinates>;

export function current(target: Target, request = api, reader = githubReader) {
  const actor = viewer.parse(request("user"));
  const source = reader(target.repository);
  const snapshot = source.inspect(target.issueNumber);
  if (!snapshot) return;
  const { facts, invitation, ownership } = snapshot;
  const action = nextAction(facts, actor.id, Date.now());
  return {
    actor, action, facts, digest: invitation.brief.digest, kind: ownership.grant?.kind,
    scope: facts.scope ? source.policy.scopes[facts.scope] : undefined, branch: source.defaultBranch, heading: source.policy.evidence_heading,
    url: `https://github.com/${target.repository}/issues/${target.issueNumber}#issuecomment-${invitation.sourceId}`,
  };
}

export type Live = NonNullable<ReturnType<typeof current>>;

function post(target: Target, command: "claim" | "release") {
  execFileSync("gh", ["api", "--hostname", "github.com",
    `repos/${target.repository}/issues/${target.issueNumber}/comments`, "-f", `body=/docket ${command}`],
    { stdio: "pipe" });
}

function base(cwd: string, branch: string) {
  return execFileSync("git", ["rev-parse", "--verify", "--end-of-options", `refs/remotes/upstream/${branch}^{commit}`],
    { cwd, encoding: "utf8", stdio: "pipe" }).trim();
}

const defaults = { wait: (ms: number) => setTimeout(ms), remember, current, post, prepareIssueWorktree, base, compileTaskPrompt, runAgent, runAllGates };
export type WorkServices = typeof defaults;
type Options = { resume?: boolean; wait?: boolean; progress?: (text: string) => void; agent?: string; maxTurns?: string; trustProject?: boolean };
const stop = (code: number, message: string) => ({ code, message });

export async function executeWork(input: string, release: boolean, opts: Options, deps = defaults) {
  let target;
  try {
    target = coordinates(input);
  } catch {
    return stop(2, "Expected owner/repo#number.");
  }
  const agent = opts.agent;
  if (agent !== undefined && agent !== "codex" && agent !== "claude") return stop(2, "Unsupported agent.");
  const maxTurns = Number(opts.maxTurns ?? 25);
  if (!Number.isSafeInteger(maxTurns) || maxTurns < 1) return stop(2, "Expected a positive turn count.");
  if (agent && !opts.trustProject) return stop(6, "Review the project and pass --trust-project for this run.");
  try {
    let live = deps.current(target);
    if (!live) return stop(3, "No current invitation. Ask a maintainer.");
    const { actor } = live;
    if (release) {
      if (live.action !== "START" || live.kind === "native") return stop(3, "Check ownership, assignments and linked work in GitHub.");
      deps.post(target, "release");
      const after = deps.current(target);
      return after && after.facts.holder_id !== actor.id && ["available", "ask"].includes(after.facts.state)
        ? stop(0, "Released. Local files preserved.") : stop(5, "Release pending. Check the issue before retrying.");
    }
    if (opts.resume && live.action !== "RESUME") return stop(3, "Inspect the issue. No confirmed primary PR for this account.");
    if (live.action === "ASK" && live.facts.state === "available") {
      deps.post(target, "claim");
      if (opts.wait !== false) {
        opts.progress?.("Claim requested. Waiting for confirmation from GitHub.");
        for (const delay of [3000, 5000, 8000, 12000, 15000, 17000]) {
          await deps.wait(delay);
          const fresh = deps.current(target);
          if (!fresh || fresh.actor.id !== actor.id || fresh.digest !== live.digest ||
              fresh.facts.repository_id !== live.facts.repository_id || fresh.facts.revision !== live.facts.revision) {
            return stop(5, "Account or invitation changed. Inspect the issue before starting.");
          }
          live = fresh;
          if (live.facts.state !== "available") break;
        }
      }
      if (live.facts.state === "available") return stop(5, "Claim pending. Check docket inspect before retrying.");
    }
    const { facts, action } = live;
    if (action === "RESUME" && !opts.resume) return stop(6, `Run docket resume ${input}. Continue the existing PR at https://github.com/${target.repository}/pull/${facts.primary_pr}. Read current feedback before editing.`);
    if (action !== "START" && action !== "RESUME") return stop(action === "STOP" ? 5 : 3, markdownBrief(facts, action));
    opts.progress?.("Ownership confirmed. Preparing your workspace.");
    const pr = opts.resume ? primary(target.repository, live) : undefined;
    let { worktreePath } = deps.prepareIssueWorktree({
      ...target, defaultBranch: live.branch, contributorLogin: actor.login, skipForkEnsure: true,
    });
    if (pr) worktreePath = resumeWorkspace(worktreePath, target.repository, pr, live);
    const feedback = pr ? reviewContext(target.repository, pr) : "";
    const baseRef = deps.base(worktreePath, live.branch);
    deps.remember(worktreePath, { issue: target.repository + "#" + target.issueNumber, base: baseRef, pr,
      actor: actor.id, repo: facts.repository_id, revision: facts.revision, digest: live.digest, agent });
    const brief = `${markdownBrief(facts, action)}\n\n${live.url}\nBase ${baseRef}`;
    const message = [brief, feedback, "Workspace " + worktreePath].filter(Boolean).join("\n\n");
    if (!agent) return { code: 0, message, worktreePath, baseRef, facts, pr };
    return assist(target, live, worktreePath, baseRef, message, agent, maxTurns, deps, pr);
  } catch {
    if (opts.resume) return stop(5, "Could not confirm the PR or a matching workspace. Local files preserved. Check git status, the PR author and the latest commit on GitHub before retrying.");
    return stop(5, "Could not confirm GitHub or workspace state. Inspect local files and retry.");
  }
}

function assist(target: Target, live: Live, cwd: string, baseRef: string, message: string,
  agent: SupportedAgent, maxTurns: number, deps: WorkServices, pr?: ReturnType<typeof primary>) {
  let feedback;
  for (let attempt = 0; attempt < 2; attempt++) {
    const fresh = deps.current(target);
    if (fresh?.action !== live.action || fresh.actor.id !== live.actor.id || fresh.digest !== live.digest ||
        (pr && (fresh.facts.primary_pr !== pr.number || primary(target.repository, fresh).head !== pr.head)) ||
        fresh.facts.revision !== live.facts.revision || fresh.facts.repository_id !== live.facts.repository_id) {
      return stop(5, "Ownership or brief changed. Review the issue.");
    }
    const taskPath = deps.compileTaskPrompt({
      worktreePath: cwd, baseRef, issueNumber: target.issueNumber, issueTitle: live.facts.goal,
      issueBody: message, retryFeedback: feedback,
    });
    let result;
    try {
      result = deps.runAgent({ agent, worktreePath: cwd, taskPath, maxTurns });
    } catch {
      return stop(5, `No valid agent report. Review the local patch and brief at ${taskPath}.`);
    }
    const report = deps.runAllGates({ baseRef, trustBaseConfig: true, trustProject: true,
      cwd, revision: live.facts.revision });
    if (report.passed || attempt || report.violations.some((v) => v.rule !== "verification_command_failed")) {
      return { code: report.passed ? 0 : 4, message: message + "\nReview the local diff before submission.",
        agent: result, report };
    }
    feedback = report.violations.map((v) => v.rule).join(", ");
  }
  throw new Error("No attempt");
}
