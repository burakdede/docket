import assert from "node:assert/strict";
import { it } from "node:test";
import { current, coordinates, executeWork, type Live, type WorkServices } from "../../src/github/work.js";
import { issueSchema } from "../../src/core/decision.js";

const input = "acme/widget#42";
const opts = { agent: "codex", trustProject: true };
const live: Live = {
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
    remember: () => {},
    current: () => live,
    post: (_, command) => calls.push(command),
    prepareIssueWorktree(params) {
      assert.equal(params.skipForkEnsure, true);
      calls.push("prepare");
      return { worktreePath: "local", branchName: "local", forkFullName: "sam/widget" };
    },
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

it("starts no work on invalid input, stale state, a disputed claim or an existing PR", () => {
  const { deps, calls } = fixture();
  for (const bad of ["../repo#42", "owner/..#1", "invalid"]) assert.equal(executeWork(bad, false, {}, deps).code, 2);
  assert.equal(executeWork(input, false, { agent: "unknown" }, deps).code, 2);
  assert.equal(executeWork(input, false, { agent: "codex" }, deps).code, 6);
  assert.equal(executeWork(input, false, { maxTurns: "-1" }, deps).code, 2);
  for (const action of ["ASK", "OTHER", "STOP", "RESUME"] as const) {
    deps.current = () => ({ ...live, action });
    assert.ok(executeWork(input, false, opts, deps).code);
  }
  deps.current = () => undefined;
  assert.equal(executeWork(input, false, opts, deps).code, 3);
  assert.deepEqual(calls, []);
  assert.throws(() => current(coordinates(input), () => null));
});

it("prepares manually by default and checks freshness again before execution", () => {
  const { deps, calls } = fixture();
  assert.equal(executeWork(input, false, {}, deps).code, 0);
  let reads = 0;
  deps.current = () => ++reads === 1 ? live : { ...live, digest: "new" };
  assert.equal(executeWork(input, false, opts, deps).code, 5);
  assert.deepEqual(calls, ["prepare", "prepare"]);
});

it("permits one correction, leaves publication to a human and stops on invalid reports", () => {
  for (const succeeds of [true, false]) {
    const { deps, calls } = fixture();
    const pass = deps.runAllGates;
    let attempts = 0;
    deps.runAllGates = (params) => ++attempts === 2 && succeeds ? pass(params) : {
      ...pass(params), passed: false, violations: [{ rule: "verification_command_failed", message: "private log" }],
    };
    assert.equal(executeWork(input, false, opts, deps).code, succeeds ? 0 : 4);
    assert.deepEqual(calls, ["prepare", "initial", "agent", "verification_command_failed", "agent"]);
    deps.runAgent = () => { throw new Error("malformed"); };
    assert.equal(executeWork(input, false, opts, deps).code, 5);
  }
});

it("does not mistake posting a command for ownership or confirmed release", () => {
  const { deps, calls } = fixture();
  const free = { ...live, action: "ASK" as const, facts: { ...live.facts, state: "available" as const, holder_id: null } };
  deps.current = () => free;
  assert.equal(executeWork(input, false, opts, deps).code, 5);
  deps.current = () => ({ ...live, kind: "native" });
  assert.equal(executeWork(input, true, {}, deps).code, 3);
  deps.current = () => live;
  assert.equal(executeWork(input, true, {}, deps).code, 5);
  let reads = 0;
  deps.current = () => ++reads === 1 ? live : free;
  assert.equal(executeWork(input, true, {}, deps).code, 0);
  assert.deepEqual(calls, ["claim", "release", "release"]);
});
