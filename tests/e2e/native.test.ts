import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { it } from "node:test";
import assert from "node:assert/strict";
import type { Comment } from "../../src/core/history.js";

it("runs the packaged Action through opt-in, draft, review, revision and unlink", () => {
  const cwd = mkdtempSync(join(tmpdir(), "docket-events-"));
  const file = join(cwd, "state.json");
  const owner = { id: 1, login: "sam", type: "User" };
  const labels = [{ name: "existing", description: null }];
  let state = { owner, issue: [] as Comment[], pr: [] as Comment[], issueLabels: labels, prLabels: labels,
    receipts: [] as string[], requested: false, last: 10, labels, draft: true, linked: false, body: "" };
  function run(event = "issues") {
    writeFileSync(file, JSON.stringify(state));
    execFileSync(process.execPath, [resolve("action/index.mjs")], { cwd, stdio: "pipe", env: {
      PATH: cwd + ":" + process.env.PATH, INPUT_TOKEN: "fixture", INPUT_ISSUE: "42",
      GITHUB_REPOSITORY: "acme/project", GITHUB_EVENT_NAME: event, GITHUB_EVENT_PATH: join(cwd, "event.json"),
    } });
    state = JSON.parse(readFileSync(file, "utf8"));
  }
  function comment(body: string, user = owner) {
    const at = "2026-01-01T00:00:00Z";
    state.issue.push({ id: ++state.last, user, body, created_at: at, updated_at: at });
  }
  try {
    writeFileSync(join(cwd, "gh"), readFileSync("tests/fixtures/github.cjs"), { mode: 0o755 });
    writeFileSync(join(cwd, "event.json"), JSON.stringify({
      repository: { full_name: "acme/project", private: false, default_branch: "main" }, issue: { number: 42 },
    }));
    run();
    assert.equal(state.issue.length, 0);
    assert.deepEqual(state.labels, labels);
    comment("/docket open");
    writeFileSync(join(cwd, "event.json"), JSON.stringify({
      repository: { full_name: "acme/project", private: false, default_branch: "main" },
      issue: { number: 42 }, action: "created", comment: state.issue[0],
    }));
    run("issue_comment");
    const card = state.issue[1]!.id;
    assert.equal(state.issueLabels.at(-1)?.name, "docket:owned");
    state.linked = true;
    run();
    const review = state.pr[0]!.id;
    assert.equal(state.prLabels.at(-1)?.name, "docket:author");
    state.draft = false;
    state.body = "Fixes #42\n\n## Evidence\nCount 0 to 2";
    run();
    assert.equal(state.prLabels.at(-1)?.name, "docket:review");
    comment("/docket open\nGoal: Preserve staging");
    run();
    assert.equal(state.prLabels.at(-1)?.name, "docket:attention");
    comment("/docket accept", { id: 2, login: "lee", type: "User" });
    run();
    assert.equal(state.prLabels.at(-1)?.name, "docket:review");
    assert.equal(state.issue[1]!.id, card);
    assert.match(state.issue[1]!.body, /revision 2/);
    state.requested = true;
    const at = new Date().toISOString();
    const ready = { id: ++state.last, user: { ...owner, id: 8, login: "guest" },
      body: "/docket ready", created_at: at, updated_at: at };
    state.pr.push(ready);
    run();
    assert.equal(state.prLabels.at(-1)?.name, "docket:author");
    state.pr.push({ ...ready, id: ++state.last, user: owner });
    run();
    assert.equal(state.prLabels.at(-1)?.name, "docket:review");
    assert.deepEqual(state.receipts, ["/issues/comments/11/reactions:eyes"]);
    state.linked = false;
    run();
    assert.equal(state.pr.filter((entry) => entry.user.type === "Bot").length, 1);
    assert.equal(state.pr[0]?.id, review);
    assert.match(state.pr[0]!.body, /retired/);
    assert.deepEqual(state.prLabels, labels);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
