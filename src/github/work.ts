import { execFileSync } from "node:child_process";
import { z } from "zod";
import { compileTaskPrompt, runAgent, type SupportedAgent } from "../agent/adapters.js";
import { markdownBrief, nextAction } from "../core/decision.js";
import { runAllGates } from "../gate/runner.js";
import { remember } from "../git/workspace.js";
import { prepareIssueWorktree } from "../git/worktree.js";
import { parseIssueUrl } from "./lease.js";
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

const defaults = { remember, current, post, prepareIssueWorktree, base, compileTaskPrompt, runAgent, runAllGates };
export type WorkServices = typeof defaults;
type Options = { agent?: string; maxTurns?: string; trustProject?: boolean };
const stop = (code: number, message: string) => ({ code, message });

export function executeWork(input: string, release: boolean, opts: Options, deps = defaults) {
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
    const live = deps.current(target);
    if (!live) return stop(3, "No current invitation. Ask a maintainer.");
    const { facts, action, actor } = live;
    if (release) {
      if (action !== "START" || live.kind === "native") return stop(3, "Check ownership, assignments and linked work in GitHub.");
      deps.post(target, "release");
      const after = deps.current(target);
      return after && after.facts.holder_id !== actor.id && ["available", "ask"].includes(after.facts.state)
        ? stop(0, "Released. Local files preserved.") : stop(5, "Release pending. Check the issue before retrying.");
    }
    if (action === "ASK" && facts.state === "available") {
      deps.post(target, "claim");
      return stop(5, "Claim requested. Check ownership with docket inspect before starting.");
    }
    if (action === "RESUME") return stop(6, `Continue the existing PR at https://github.com/${target.repository}/pull/${facts.primary_pr}. Read current feedback before editing.`);
    if (action !== "START") return stop(action === "STOP" ? 5 : 3, markdownBrief(facts, action));
    const { worktreePath } = deps.prepareIssueWorktree({
      ...target, defaultBranch: live.branch, contributorLogin: actor.login, skipForkEnsure: true,
    });
    const baseRef = deps.base(worktreePath, live.branch);
    deps.remember(worktreePath, { issue: target.repository + "#" + target.issueNumber, base: baseRef,
      actor: actor.id, repo: facts.repository_id, revision: facts.revision, digest: live.digest, agent });
    const brief = `${markdownBrief(facts, action)}\n\n${live.url}\nBase ${baseRef}`;
    const message = `${brief}\n\nWorkspace ${worktreePath}`;
    if (!agent) return { code: 0, message, worktreePath, baseRef, facts };
    return assist(target, live, worktreePath, baseRef, message, agent, maxTurns, deps);
  } catch {
    return stop(5, "Could not confirm GitHub or workspace state. Inspect local files and retry.");
  }
}

function assist(target: Target, live: Live, cwd: string, baseRef: string, message: string,
  agent: SupportedAgent, maxTurns: number, deps: WorkServices) {
  let feedback;
  for (let attempt = 0; attempt < 2; attempt++) {
    const fresh = deps.current(target);
    if (fresh?.action !== "START" || fresh.actor.id !== live.actor.id || fresh.digest !== live.digest ||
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
