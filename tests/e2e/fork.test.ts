import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createProgram } from "../../src/cli.js";
import { executeWork } from "../../src/github/work.js";
import { it } from "node:test";
import assert from "node:assert/strict";

it("checks ownership, prepares a real mirror and previews a fork draft without publishing", async () => {
  const root = mkdtempSync(join(tmpdir(), "docket-fork-"));
  const file = join(root, "github.json");
  const actor = { login: "sam", type: "User", id: 1 };
  const time = "2026-01-01T00:00:00Z";
  const env = {
    GITHUB_TOKEN: "fixture", PATH: root + ":" + process.env.PATH, HOME: root, DOCKET_HOME: join(root, "local"),
    GIT_AUTHOR_NAME: "Lee", GIT_AUTHOR_EMAIL: "lee@example.com",
    GIT_COMMITTER_NAME: "Lee", GIT_COMMITTER_EMAIL: "lee@example.com",
    GIT_CONFIG_NOSYSTEM: "1", FIXTURE_STATE: file,
  };
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, env, encoding: "utf8", stdio: "pipe" }).trim();
  const run = (cwd: string, expected: number, ...args: string[]) => {
    const result = spawnSync(process.execPath, [resolve("dist/cli.js"), ...args, "--json"], { env, cwd, encoding: "utf8" });
    assert.equal(result.status, expected, result.stderr + result.stdout);
    return JSON.parse(result.stdout);
  };
  async function local(cwd: string, expected: number, ...args: string[]) {
    const before = process.cwd();
    const code = process.exitCode;
    const log = console.log;
    const lines: string[] = [];
    try {
      process.chdir(cwd);
      console.log = line => lines.push(line);
      process.exitCode = 0;
      await createProgram(true).parseAsync(["node", "docket", ...args, "--json"]);
      assert.equal(process.exitCode, expected, lines.join("\n"));
      return JSON.parse(lines.join("\n"));
    } finally {
      console.log = log;
      process.exitCode = code;
      process.chdir(before);
    }
  }
  const previous = { ...process.env };
  Object.assign(process.env, env);
  try {
    git("init", "-b", "main", "project");
    writeFileSync(join(root, "project/test.txt"), "base");
    git("-C", "project", "add", ".");
    git("-C", "project", "commit", "-m", "Start fixture");
    git("config", "--global", "url." + join(root, "project") + ".insteadOf", "https://github.com/acme/project.git");
    writeFileSync(join(root, "gh"), readFileSync("tests/fixtures/github.cjs"), { mode: 0o755 });
    const issue = "acme/project#42";
    const state = { owner: actor, issue: [{ id: 1, user: actor, created_at: time, updated_at: time, body: "/docket open" }],
      base: git("-C", "project", "rev-parse", "HEAD"), linked: false, draft: true, body: "Fixes #42" };
    writeFileSync(file, JSON.stringify(state));
    assert.equal(run(root, 0, "inspect", issue).action, "START");
    const { worktreePath } = run(root, 0, "grab", issue);
    const changed = join(worktreePath, "new.txt");
    const assisted = run(root, 0, "grab", issue, "--assisted");
    assert.equal(assisted.worktreePath, worktreePath);
    assert.equal(assisted.agent, undefined);
    assert.equal(existsSync(changed), false);
    writeFileSync(changed, "session edit");
    assert.equal(run(root, 0, "grab", issue).worktreePath, worktreePath);
    run(worktreePath, 0, "verify", "--evidence", "File count 0 to 1");
    assert.match(run(worktreePath, 6, "submit").summary, /existing session/);
    const protectedState = { ...state, policy: "version: 1\nagents: {exclude_labels: [starter]}",
      issueLabels: [{ name: "starter" }] };
    writeFileSync(file, JSON.stringify(protectedState));
    assert.match(run(worktreePath, 5, "submit").reason, /manual work/);
    assert.match(run(root, 5, "grab", issue, "--assisted").message, /manual work/);
    assert.equal(readFileSync(changed, "utf8"), "session edit");
    writeFileSync(file, JSON.stringify(state));
    rmSync(changed);
    for (const agent of ["codex", "claude"]) {
      writeFileSync(join(root, agent), readFileSync("tests/fixtures/agent.cjs"), { mode: 0o755 });
      const result = run(root, 0, "grab", issue, "--agent", agent, "--trust-project", "--no-retry");
      assert.equal(result.agent.version, agent + " fixture");
      assert.match(result.report.evidence, /File count 0 to 1/);
      assert.match(run(worktreePath, 6, "submit").summary, new RegExp("Assisted by " + agent));
      assert.equal(readFileSync(changed, "utf8"), "new file");
      rmSync(changed);
    }
    writeFileSync(changed, "new file");
    assert.equal(run(root, 0, "grab", issue).worktreePath, worktreePath);
    assert.ok(existsSync(changed));
    const report = run(worktreePath, 0, "verify", "--evidence", "File count 0 to 1");
    assert.equal(report.files_changed, 1);
    const preview = run(worktreePath, 6, "submit");
    assert.deepEqual(await local(worktreePath, 6, "submit"), preview);
    assert.equal(preview.draft.commit, report.candidate_commit);
    assert.doesNotMatch(preview.evidence, /Assisted by/);
    assert.match(preview.summary, /new.txt/);
    assert.match(preview.summary, /No local commands ran/);
    assert.match(preview.summary, /No path scope configured/);
    assert.match(preview.draft.body, /Fixes #42/);
    assert.match(preview.patch, /new file/);
    assert.doesNotMatch(preview.patch, /TASK\.md/);
    git("-C", worktreePath, "push", "origin", report.candidate_commit + ":refs/pull/87/head");
    Object.assign(state, { head: report.candidate_commit, requested: new Date(Date.now() - 60000).toISOString() });
    state.linked = true;
    writeFileSync(file, JSON.stringify(state));
    assert.equal(run(worktreePath, 0, "inspect", issue).action, "RESUME");
    assert.equal(run(worktreePath, 5, "submit").draft, undefined);
    writeFileSync(changed, "more local work");
    assert.match(run(root, 5, "resume", issue).message, /preserved/);
    assert.equal(readFileSync(changed, "utf8"), "more local work");
    writeFileSync(changed, "new file");
    const resumed = await executeWork(issue, false, { resume: true });
    assert.equal(resumed.code, 0, resumed.message);
    assert.ok("worktreePath" in resumed && resumed.worktreePath);
    assert.match(resumed.message, /Include ignored files/);
    assert.match(resumed.message, /count.ts/);
    assert.doesNotMatch(resumed.message, /resolved.ts/);
    assert.match(resumed.message, /Changes since review/);
    assert.ok(resumed.message.includes("Reviewed " + state.base));
    assert.ok(resumed.message.includes("Head " + report.candidate_commit));
    assert.match(resumed.message, /added · new.txt/);
    assert.ok(resumed.message.includes("Previous local report at " + report.candidate_commit));
    assert.match(resumed.message, /Open change requests \(1\)/);
    assert.match(resumed.message, /reviewer decides/);
    Object.assign(state, { head: state.base });
    writeFileSync(file, JSON.stringify(state));
    assert.match(run(root, 5, "resume", issue).message, /preserved/);
    Object.assign(state, { head: report.candidate_commit });
    writeFileSync(file, JSON.stringify(state));
    assert.equal(git("-C", resumed.worktreePath, "rev-parse", "HEAD"), report.candidate_commit);
    assert.equal(run(root, 0, "resume", issue).worktreePath, resumed.worktreePath);
    const session = run(root, 0, "resume", issue, "--assisted");
    assert.equal(session.worktreePath, resumed.worktreePath);
    assert.equal(session.agent, undefined);
    writeFileSync(file, JSON.stringify({ ...protectedState, linked: true, head: report.candidate_commit }));
    assert.match(run(root, 5, "resume", issue, "--assisted").message, /manual work/);
    assert.match(run(resumed.worktreePath, 5, "verify").reason, /manual work/);
    writeFileSync(file, JSON.stringify(state));
    for (const agent of ["codex", "claude"]) {
      const result = run(root, 0, "resume", issue, "--agent", agent, "--trust-project", "--no-retry");
      assert.equal(result.agent.version, agent + " fixture");
      assert.equal(result.worktreePath, resumed.worktreePath);
    }
    assert.equal((await local(resumed.worktreePath, 0, "verify")).files_changed, 1);
    assert.equal(run(resumed.worktreePath, 5, "submit").draft, undefined);
    writeFileSync(join(resumed.worktreePath, "test.txt"), "pending edits");
    assert.match(run(root, 5, "resume", issue).message, /preserved/);
    assert.equal(readFileSync(changed, "utf8"), "new file");
  } finally {
    for (const key of Object.keys(env)) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
    rmSync(root, { recursive: true, force: true });
  }
});
