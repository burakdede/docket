import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { executeGrab, executeRelease, type GrabDeps } from "../../src/cli.js";
import { GateConfigSchema } from "../../src/gate/schema.js";

function makeStubDeps(overrides: Partial<GrabDeps> = {}): GrabDeps {
  const config = GateConfigSchema.parse({
    version: 1,
    verification: { commands: ["npm test"] },
    constraints: { allowed_paths: ["src/**", "tests/**"] },
  });

  return {
    parseIssueUrl: () => ({ owner: "acme", repo: "widget", issueNumber: 42 }),
    getAuthenticatedUser: () => "alice",
    getDefaultBranch: () => "main",
    acquireLease: async () => ({
      title: "Fix bug",
      body: "Details",
      lease: { v: 1, status: "leased", holder: "alice", expires_at: "2099-01-01T00:00:00.000Z" },
    }),
    prepareIssueWorktree: () => ({
      worktreePath: "/tmp/wt",
      branchName: "docket/issue-42",
      forkFullName: "alice/widget",
    }),
    loadGateConfig: () => config,
    installDeps: () => {},
    compileTaskPrompt: () => "/tmp/wt/.docket/TASK.md",
    runAgent: () => {},
    stageUntracked: () => {},
    runAllGates: () => ({
      passed: true,
      head_sha: "deadbeef",
      base_ref: "upstream/main",
      files_changed: 2,
      lines_added: 10,
      bytes_added: 200,
      violations: [],
      command_results: [{ command: "npm test", exit_code: 0, output: "ok" }],
    }),
    getDiffSummaryForReview: () => " src/a.ts | 5 +++++\n tests/a.test.ts | 5 +++++",
    confirmDiff: async () => true,
    commitPushAndCreatePr: () => "https://github.com/acme/widget/pull/99",
    ...overrides,
  };
}

describe("executeGrab & executeRelease", () => {
  it("rejects unsupported --agent values", async () => {
    await assert.rejects(
      () =>
        executeGrab(
          "https://github.com/acme/widget/issues/42",
          { trustProject: true, agent: "unknown", maxTurns: "25", yes: true },
          makeStubDeps()
        ),
      /Unsupported agent: unknown/
    );
  });

  it("retries up to 2 times (3 total attempts) feeding violations back, then submits on pass", async () => {
    const feedbacks: Array<string | undefined> = [];
    let attempt = 0;
    let stagedCount = 0;

    const res = await executeGrab(
      "https://github.com/acme/widget/issues/42",
      { trustProject: true, agent: "claude", maxTurns: "10", yes: true },
      makeStubDeps({
        compileTaskPrompt(params) {
          feedbacks.push(params.retryFeedback);
          return "/tmp/wt/.docket/TASK.md";
        },
        stageUntracked() {
          stagedCount++;
        },
        runAllGates() {
          attempt++;
          if (attempt < 3) {
            return {
              passed: false,
              head_sha: "abc",
              base_ref: "upstream/main",
              files_changed: 1,
              lines_added: 5,
              bytes_added: 50,
              violations: [{ rule: "require_tests_modified", message: "No test modified" }],
              command_results: [],
            };
          }
          return {
            passed: true,
            head_sha: "abc",
            base_ref: "upstream/main",
            files_changed: 2,
            lines_added: 10,
            bytes_added: 100,
            violations: [],
            command_results: [],
          };
        },
      })
    );

    assert.equal(res.status, "submitted");
    assert.equal(res.prUrl, "https://github.com/acme/widget/pull/99");
    assert.equal(stagedCount, 3);
    assert.equal(feedbacks[0], undefined);
    assert.match(feedbacks[1] ?? "", /\[require_tests_modified\]/);
    assert.match(feedbacks[2] ?? "", /\[require_tests_modified\]/);
  });

  it("aborts PR creation when human declines [y/N] diff checkpoint", async () => {
    let pushed = false;
    const res = await executeGrab(
      "https://github.com/acme/widget/issues/42",
      { trustProject: true, agent: "codex", maxTurns: "25", yes: false },
      makeStubDeps({
        confirmDiff: async () => false,
        commitPushAndCreatePr() {
          pushed = true;
          return "";
        },
      })
    );

    assert.equal(res.status, "aborted");
    assert.equal(pushed, false);
  });

  it("returns exhausted when all 3 attempts fail without creating a PR", async () => {
    let pushed = false;
    const res = await executeGrab(
      "https://github.com/acme/widget/issues/42",
      { trustProject: true, agent: "claude", maxTurns: "25", yes: true },
      makeStubDeps({
        runAllGates: () => ({
          passed: false,
          head_sha: "abc",
          base_ref: "upstream/main",
          files_changed: 1,
          lines_added: 5,
          bytes_added: 50,
          violations: [{ rule: "max_files_changed", message: "Too many files" }],
          command_results: [],
        }),
        commitPushAndCreatePr() {
          pushed = true;
          return "";
        },
      })
    );

    assert.equal(res.status, "exhausted");
    assert.equal(pushed, false);
  });

  it("posts /release and removes local worktree on executeRelease", () => {
    const events: string[] = [];
    executeRelease("https://github.com/acme/widget/issues/42", {
      parseIssueUrl: () => ({ owner: "acme", repo: "widget", issueNumber: 42 }),
      postReleaseComment: (o, r, n) => events.push(`release:${o}/${r}#${n}`),
      removeIssueWorktree: (o, r, n) => events.push(`remove:${o}/${r}#${n}`),
    });
    assert.deepEqual(events, ["release:acme/widget#42", "remove:acme/widget#42"]);
  });
});
