import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { it } from "node:test";
import assert from "node:assert/strict";

it("checks ownership, prepares a real mirror and previews a fork draft without publishing", () => {
  const root = mkdtempSync(join(tmpdir(), "docket-fork-"));
  const file = join(root, "github.json");
  const actor = { login: "sam", type: "User", id: 1 };
  const time = "2026-01-01T00:00:00Z";
  const env = {
    PATH: root + ":" + process.env.PATH, HOME: root, DOCKET_HOME: join(root, "local"),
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
    writeFileSync(changed, "new file");
    assert.equal(run(root, 0, "grab", issue).worktreePath, worktreePath);
    assert.ok(existsSync(changed));
    const report = run(worktreePath, 0, "verify", "--evidence", "File count 0 to 1");
    assert.equal(report.files_changed, 1);
    const preview = run(worktreePath, 6, "submit");
    assert.equal(preview.draft.commit, report.candidate_commit);
    assert.match(preview.summary, /new.txt/);
    assert.match(preview.summary, /No local commands ran/);
    assert.match(preview.summary, /No path scope configured/);
    assert.match(preview.draft.body, /Fixes #42/);
    assert.match(preview.patch, /new file/);
    state.linked = true;
    writeFileSync(file, JSON.stringify(state));
    assert.equal(run(worktreePath, 0, "inspect", issue).action, "RESUME");
    assert.equal(run(worktreePath, 5, "submit").draft, undefined);
    assert.equal(readFileSync(changed, "utf8"), "new file");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
