import { PolicyError } from "../core/policy.js";
import { execFileSync } from "node:child_process";
import { setTimeout } from "node:timers/promises";
import { z } from "zod";
import { AgentFailure, compileTaskPrompt, runAgent, type SupportedAgent } from "../agent/adapters.js";
import { markdownBrief, nextAction } from "../core/decision.js";
import { agentStatements } from "../core/evidence.js";
import { gateConfigAt, runAllGates } from "../gate/runner.js";
import { git, recordVerification, remember, type Context } from "../git/workspace.js";
import { prepareIssueWorktree } from "../git/worktree.js";
import { parseIssueUrl } from "./lease.js";
import { primary, priorEvidence, resumeWorkspace, reviewContext } from "./resume.js";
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
    actor, action, facts, agentAccess: snapshot.agentAccess, contributions: snapshot.contributions,
    digest: invitation.brief.digest, kind: ownership.grant?.kind,
    scope: facts.scope ? source.policy.scopes[facts.scope] : undefined, branch: source.defaultBranch, heading: source.policy.evidence_heading,
    url: `https://github.com/${target.repository}/issues/${target.issueNumber}#issuecomment-${invitation.sourceId}`,
  };
}

export type Live = NonNullable<ReturnType<typeof current>>;

export function requireAgentAccess(live: Live) {
  if (!live.agentAccess.allowed) throw new PolicyError(live.agentAccess.reason + " " + live.url);
}

function post(target: Target, command: "claim" | "release") {
  execFileSync("gh", ["api", "--hostname", "github.com",
    `repos/${target.repository}/issues/${target.issueNumber}/comments`, "-f", `body=/docket ${command}`],
    { stdio: "pipe" });
}

function base(cwd: string, branch: string) {
  return execFileSync("git", ["rev-parse", "--verify", "--end-of-options", `refs/remotes/upstream/${branch}^{commit}`],
    { cwd, encoding: "utf8", stdio: "pipe" }).trim();
}

const defaults = { git, gateConfigAt, recordVerification, wait: (ms: number) => setTimeout(ms), remember, current, post, prepareIssueWorktree, base, compileTaskPrompt, runAgent, runAllGates };
export type WorkServices = typeof defaults;
type Options = { assisted?: boolean; resume?: boolean; retry?: boolean; wait?: boolean; progress?: (text: string) => void; agent?: string; maxTurns?: string; trustProject?: boolean };
const stop = (code: number, message: string) => ({ code, message });

export async function executeWork(input: string, release: boolean, opts: Options, deps = defaults) {
  let target;
  try {
    target = coordinates(input);
  } catch {
    return stop(2, "Expected owner/repo#number.");
  }
  const agent = opts.agent;
  if (agent && opts.assisted) return stop(2, "Choose --assisted for this session or --agent to launch a client.");
  const assisted = opts.assisted || !!agent;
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
    if (assisted) requireAgentAccess(live);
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
          if (assisted) requireAgentAccess(fresh);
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
    const earlier = pr ? priorEvidence(worktreePath, live, target.repository) : "";
    if (pr) worktreePath = resumeWorkspace(worktreePath, target.repository, pr, live);
    const feedback = pr ? reviewContext(target.repository, pr, live.heading) : "";
    const baseRef = deps.base(worktreePath, live.branch);
    const work = deps.remember(worktreePath, {
      issue: target.repository + "#" + target.issueNumber, base: baseRef, pr, actor: actor.id,
      repo: facts.repository_id, revision: facts.revision, digest: live.digest, agent, assisted: opts.assisted,
    });
    const brief = `${markdownBrief(facts, action)}\n\n${live.url}\nBase ${baseRef}`;
    const message = [brief, feedback, "Workspace " + worktreePath].filter(Boolean).join("\n\n");
    if (!agent) {
      const summary = earlier ? message + "\n" + earlier.replace(/[\x00-\x1f\x7f-\x9f]/g, " ") : message;
      return { code: 0, message: summary, worktreePath, baseRef, facts, pr };
    }
    return assist(target, live, worktreePath, work, pr ? message + "\nDo not push or open another PR." : message, { agent, maxTurns, retry: opts.retry }, deps);
  } catch (error) {
    if (error instanceof PolicyError) return stop(5, error.message);
    if (opts.resume) return stop(5, "Could not confirm the PR or a matching workspace. Local files preserved. Check git status, the PR author and the latest commit on GitHub before retrying.");
    return stop(5, "Could not confirm GitHub or workspace state. Inspect local files and retry.");
  }
}

function assist(target: Target, live: Live, cwd: string, work: Context, message: string,
  { agent, maxTurns, retry = true }: { agent: SupportedAgent; maxTurns: number; retry?: boolean }, deps: WorkServices) {
  const { base: baseRef, pr } = work;
  const head = deps.git(cwd, "rev-parse", "HEAD");
  const config = deps.gateConfigAt(baseRef, cwd);
  function stillCurrent() {
    const fresh = deps.current(target);
    if (fresh) requireAgentAccess(fresh);
    return deps.git(cwd, "rev-parse", "HEAD") === head &&
      fresh?.action === live.action && fresh.actor.id === live.actor.id && fresh.digest === live.digest &&
      fresh.branch === live.branch && JSON.stringify(fresh.scope) === JSON.stringify(live.scope) &&
      fresh.facts.revision === live.facts.revision && fresh.facts.repository_id === live.facts.repository_id &&
      (!pr || (fresh.facts.primary_pr === pr.number && primary(target.repository, fresh).head === pr.head));
  }
  const changed = { ...stop(5, `Ownership, scope, checkout or PR changed. Review the issue and inspect local files in ${cwd}.`),
    worktreePath: cwd };
  let feedback;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!stillCurrent()) return changed;
    const taskPath = deps.compileTaskPrompt({
      worktreePath: cwd, baseRef, issueNumber: target.issueNumber, issueTitle: live.facts.goal,
      issueBody: message, scope: live.scope, config: config ?? undefined, retryFeedback: feedback,
    });
    let result;
    try {
      result = deps.runAgent({ agent, worktreePath: cwd, taskPath, maxTurns });
    } catch (error) {
      const reason = error instanceof AgentFailure ? error.message : "No valid agent report.";
      return { ...stop(5, `${reason} Open ${cwd} and run git status and git diff. Keep untracked files. Brief: ${taskPath}`),
        worktreePath: cwd, taskPath };
    }
    if (!stillCurrent()) return changed;
    const report = deps.runAllGates({ baseRef, trustBaseConfig: true, trustProject: true,
      cwd, revision: live.facts.revision });
    const observations = agentStatements(result.report.observations);
    const limitations = agentStatements(result.report.limitations);
    if (observations.length || limitations.length) {
      const checks = report.command_results.filter(check => check.exit_code === 0).length;
      const lines = [
        ...observations.map(text => "Agent observation — " + text),
        ...limitations.map(text => "Limitation: " + text),
        checks ? "Local verification commands passed: " + checks : "No local verification commands ran.",
      ];
      report.evidence = lines.map(line => line.replace(/\s+/g, " ").replace(/[\\`*_{}[\]()<>!#|~@]/g, "\\$&")).join("\n\n");
    }
    const verified = deps.recordVerification(cwd, work, live.scope, report, true);
    const placeholderOnly = !verified.evidence && result.report.observations.length + result.report.limitations.length > 0;
    if ((verified.passed && !placeholderOnly) || !retry || attempt || report.violations.some((v) => v.rule !== "verification_command_failed")) {
      const next = !verified.passed ? "Resolve the verification failures before continuing."
        : !verified.evidence ? "Add an observation with docket verify --evidence."
        : pr ? "Review the evidence and update the existing PR." : "Review the diff and confirm the evidence with docket submit.";
      return { code: verified.passed ? 0 : 4, message: message + "\n" + next,
        agent: result, report: verified, worktreePath: cwd };
    }
    feedback = verified.passed
      ? "Report the observed behavior or explain what prevented verification. Do not edit the patch."
      : report.violations.map((v) => v.rule).join(", ");
  }
  throw new Error("No attempt");
}
