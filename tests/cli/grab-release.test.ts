import assert from "node:assert/strict";
import { it } from "node:test";
import { current, coordinates, executeWork, type Live, type WorkServices } from "../../src/github/work.js";
import { evaluateAccess } from "../../src/core/policy.js";
import { issueSchema } from "../../src/core/decision.js";

const input = "acme/widget#42";
const opts = { agent: "codex", trustProject: true };
const live: Live = {
  contributions: { description: "standard", ai_disclosure: "project" },
  agentAccess: { allowed: true },
  action: "START", actor: { id: 1, login: "sam" }, branch: "main", heading: "Evidence", url: "issue",
  kind: "select", scope: undefined, digest: "digest",
  facts: issueSchema.parse({
    schema: "docket.issue/v1", issue: 42, mode: "select", repository_id: 1, revision: 1, state: "owned",
    holder_id: 1, holder_login: "sam", expires_at: null, primary_pr: null, related_prs: [],
    goal: "Count files", exclude: [], evidence: "Show before and after", scope: null,
    reason: "assigned", observed_at: new Date().toISOString(),
  }),
};

function fixture() {
  const calls: string[] = [];
  const deps: WorkServices = {
    wait: async () => {},
    remember: (_, work) => work,
    recordVerification: (_, work, __, report) => ({
      ...report, contract_hash: work.digest, scope: { state: "unscoped" as const, paths: report.paths },
    }),
    current: () => live,
    post: (_, command) => calls.push(command),
    prepareIssueWorktree(params) {
      assert.equal(params.skipForkEnsure, true);
      calls.push("prepare");
      return { worktreePath: "local", branchName: "local", forkFullName: "sam/widget" };
    },
    git: () => "head",
    gateConfigAt: () => null,
    base: () => "a".repeat(40),
    compileTaskPrompt(params) { calls.push(params.retryFeedback ?? "initial"); return "task"; },
    runAgent() {
      calls.push("agent");
      return { version: "1", report: { result: "done", observations: [], checks: [], limitations: [] } };
    },
    runAllGates: () => ({
      base_sha: "base", head_sha: "head", candidate_tree: "tree", candidate_commit: "sha", revision: 1,
      policy_digest: "digest", paths: [], evidence: null, skipped_commands: [], unchecked: [],
      passed: true, base_ref: "base", files_changed: 1, lines_added: 1, bytes_added: 1,
      violations: [], command_results: [],
    }),
  };
  return { deps, calls };
}

it("checks agent access before claims, resume, launch and retries while keeping release available", async () => {
  const denied = { ...live, agentAccess: evaluateAccess(["starter"], "agent", ["starter"]) };
  const { calls, deps } = fixture();
  for (const action of ["ASK", "START", "RESUME"] as const) {
    deps.current = () => ({ ...denied, action, facts: { ...live.facts, state: "available" } });
    const result = await executeWork(input, false, { ...opts, resume: action === "RESUME" }, deps);
    assert.match(result.message, /manual work.*issue/);
  }
  assert.equal((await executeWork(input, false, { ...opts, assisted: true }, deps)).code, 2);
  assert.deepEqual(calls, []);
  deps.current = () => denied;
  assert.equal((await executeWork(input, false, {}, deps)).code, 0);
  await executeWork(input, true, {}, deps);
  assert.deepEqual(calls, ["prepare", "release"]);

  for (const changeAt of [2, 4]) {
    const { deps, calls } = fixture();
    let reads = 0;
    deps.current = () => ++reads === changeAt ? denied : live;
    const run = deps.runAllGates;
    deps.runAllGates = params => ({ ...run(params), passed: false,
      violations: [{ rule: "verification_command_failed", message: "Failed" }] });
    const result = await executeWork(input, false, opts, deps);
    assert.match(result.message, /manual work/);
    assert.deepEqual(calls, changeAt === 2 ? ["prepare"] : ["prepare", "initial", "agent"]);
  }
});

it("starts no work on invalid input, stale state, a disputed claim or an existing PR", async () => {
  const { deps, calls } = fixture();
  for (const bad of ["../repo#42", "owner/..#1", "invalid"]) assert.equal((await executeWork(bad, false, {}, deps)).code, 2);
  assert.equal((await executeWork(input, false, { agent: "unknown" }, deps)).code, 2);
  assert.equal((await executeWork(input, false, { agent: "codex" }, deps)).code, 6);
  assert.equal((await executeWork(input, false, { maxTurns: "-1" }, deps)).code, 2);
  for (const action of ["ASK", "OTHER", "STOP", "RESUME"] as const) {
    deps.current = () => ({ ...live, action });
    assert.ok((await executeWork(input, false, opts, deps)).code);
  }
  deps.current = () => undefined;
  assert.equal((await executeWork(input, false, opts, deps)).code, 3);
  assert.deepEqual(calls, []);
  assert.throws(() => current(coordinates(input), () => null));
});

it("prepares manually by default and checks freshness again before execution", async () => {
  const { deps, calls } = fixture();
  assert.equal((await executeWork(input, false, {}, deps)).code, 0);
  let reads = 0;
  deps.current = () => ++reads === 1 ? live : { ...live, digest: "new" };
  assert.equal((await executeWork(input, false, opts, deps)).code, 5);
  assert.deepEqual(calls, ["prepare", "prepare"]);
});

it("permits one correction, leaves publication to a human and stops on invalid reports", async () => {
  for (const succeeds of [true, false]) {
    const { deps, calls } = fixture();
    const pass = deps.runAllGates;
    let attempts = 0;
    deps.runAllGates = (params) => ++attempts === 2 && succeeds ? pass(params) : {
      ...pass(params), passed: false, violations: [{ rule: "verification_command_failed", message: "private log" }],
    };
    assert.equal((await executeWork(input, false, opts, deps)).code, succeeds ? 0 : 4);
    assert.deepEqual(calls, ["prepare", "initial", "agent", "verification_command_failed", "agent"]);
    deps.runAgent = () => { throw new Error("malformed"); };
    assert.equal((await executeWork(input, false, opts, deps)).code, 5);
  }
});

it("does not mistake posting a command for ownership or confirmed release", async () => {
  const { deps, calls } = fixture();
  const free = { ...live, action: "ASK" as const, facts: { ...live.facts, state: "available" as const, holder_id: null } };
  deps.current = () => free;
  assert.equal((await executeWork(input, false, opts, deps)).code, 5);
  deps.current = () => ({ ...live, kind: "native" });
  assert.equal((await executeWork(input, true, {}, deps)).code, 3);
  deps.current = () => live;
  assert.equal((await executeWork(input, true, {}, deps)).code, 5);
  let reads = 0;
  deps.current = () => ++reads === 1 ? live : free;
  assert.equal((await executeWork(input, true, {}, deps)).code, 0);
  assert.deepEqual(calls, ["claim", "release", "release"]);
});

it("waits for the same actor and revision before preparing a claimed workspace", async () => {
  const available: Live = { ...live, action: "ASK", facts: {
    ...live.facts, state: "available", mode: "self", holder_id: null, holder_login: null,
  } };
  const owned: Live = { ...live, kind: "self", facts: { ...live.facts, mode: "self" } };
  for (const [result, code] of [
    [owned, 0],
    [{ ...owned, actor: { id: 2, login: "jo" } }, 5],
    [{ ...owned, action: "OTHER" }, 3],
    [{ ...owned, digest: "replaced" }, 5],
    [{ ...owned, facts: { ...owned.facts, revision: 2 } }, 5],
    [undefined, 5],
  ] as const) {
    const { deps, calls } = fixture();
    let reads = 0;
    deps.current = () => ++reads <= 2 ? available : result;
    const outcome = await executeWork(input, false, {}, deps);
    assert.equal(outcome.code, code);
    assert.deepEqual(calls, code === 0 ? ["claim", "prepare"] : ["claim"]);
  }
});


it("bounds claim polls and offers a single-request mode", async () => {
  const { deps, calls } = fixture();
  const free: Live = { ...live, action: "ASK", facts: {
    ...live.facts, state: "available", mode: "self", holder_id: null, holder_login: null,
  } };
  deps.current = () => free;
  let delay = 0;
  deps.wait = async ms => { delay += ms; };
  assert.equal((await executeWork(input, false, { wait: false }, deps)).code, 5);
  assert.equal(delay, 0);
  assert.equal((await executeWork(input, false, {}, deps)).code, 5);
  assert.equal(delay, 60_000);
  assert.deepEqual(calls, ["claim", "claim"]);
});

it("never claims on resume or trusts a different author, fork or base", async () => {
  const { primary } = await import("../../src/github/resume.js");
  const { calls, deps } = fixture();
  assert.equal((await executeWork(input, false, { resume: true }, deps)).code, 3);
  assert.deepEqual(calls, []);
  const bound: Live = { ...live, action: "RESUME", facts: { ...live.facts, primary_pr: 87 } };
  const head = { sha: "a".repeat(40), ref: "issue-42", repo: { full_name: "sam/widget" } };
  const pull = { user: { id: 1 }, state: "open", base: { ref: "main" }, head };
  for (const patch of [{ user: { id: 7 } }, { base: { ref: "next" } },
    { head: { ...head, repo: { full_name: "lee/widget" } } }]) {
    assert.throws(() => primary("acme/widget", bound, () => ({ ...pull, ...patch })), /author/);
  }
});

it("asks once for concrete agent evidence and accepts a limitation alone", async () => {
  const { deps, calls } = fixture();
  let attempts = 0;
  deps.runAgent = () => ({ version: "1", report: {
    result: "done", observations: ["TODO", "Tests pass."], checks: [],
    limitations: ++attempts === 1 ? ["TBD"] : ["Could not reproduce on Linux."],
  } });
  const result = await executeWork(input, false, opts, deps);
  assert.equal(attempts, 2);
  assert.match(calls[2]!, /observed behavior/);
  assert.partialDeepStrictEqual(result, { report: {
    evidence: "Limitation: Could not reproduce on Linux.\n\nNo local verification commands ran.",
  } });
  attempts = 0;
  const empty = await executeWork(input, false, { ...opts, retry: false }, deps);
  assert.equal(attempts, 1);
  assert.match(empty.message, /verify --evidence/);
});

it("drafts only reported observations and counts the checks Docket actually ran", async () => {
  const { deps } = fixture();
  const pass = deps.runAllGates;
  deps.runAgent = () => ({ version: "1", report: {
    result: "done", observations: ["Waited 5s"], checks: ["claimed check"], limitations: ["No proxy"],
  } });
  deps.runAllGates = params => ({
    ...pass(params), command_results: [{ command: "npm test", exit_code: 0, output: "private log" }],
  });
  const result = await executeWork(input, false, opts, deps);
  assert.partialDeepStrictEqual(result, { report: {
    evidence: "Agent observation — Waited 5s\n\nLimitation: No proxy\n\nLocal verification commands passed: 1",
  } });
  const empty = await executeWork(input, false, opts, fixture().deps);
  assert.match(empty.message, /verify --evidence/);
});

it("keeps the patch without running checks if ownership changes during the edit", async () => {
  const { deps } = fixture();
  let reads = 0;
  deps.current = () => ++reads <= 2 ? live : { ...live, action: "OTHER" };
  let verified = false;
  const gates = deps.runAllGates;
  deps.runAllGates = params => { verified = true; return gates(params); };
  const result = await executeWork(input, false, opts, deps);
  assert.equal(verified, false);
  assert.equal(result.code, 5);
  assert.match(result.message, /Ownership/);
});

it("returns the failed verification without another agent call when retries are off", async () => {
  for (const agent of ["codex", "claude"]) {
    const { deps, calls } = fixture();
    const pass = deps.runAllGates;
    deps.runAllGates = params => ({
      ...pass(params), passed: false, violations: [{ rule: "verification_command_failed", message: "failed" }],
    });
    const result = await executeWork(input, false, { ...opts, agent, retry: false }, deps);
    assert.equal(result.code, 4);
    assert.deepEqual(calls, ["prepare", "initial", "agent"]);
  }
});
