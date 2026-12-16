import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { it } from "node:test";
import { projectIssue, publisher, write, type Snapshot, type Write } from "../../src/action/project.js";
import { latestChecks } from "../../src/github/review.js";
import { route } from "../../src/action/route.js";
import { projectReview } from "../../src/action/review.js";
import { parsePolicy } from "../../src/core/policy.js";
import { findCard } from "../../src/core/card.js";
import type { Comment } from "../../src/core/history.js";
import { githubReader } from "../../src/github/read.js";

const author = { id: 1, login: "sam", type: "User" };
const bot = { id: 41898282, login: "github-actions[bot]", type: "Bot" };
const at = "2026-01-01T00:00:00Z";
const open = { id: 1, body: "/docket open", user: author, created_at: at, updated_at: at };
function inspect(comments: Comment[], body = "Original", config?: string, labels?: string[]): Snapshot {
  const repository = "acme/project";
  const request = (path: string) => {
    if (path.endsWith("project")) return { id: 1, private: false, default_branch: "main" };
    if (path.endsWith("main")) return { tree: config ? [{ path: ".github", sha: "tree" }] : [], truncated: false };
    if (path.endsWith("/tree")) return { tree: [{ path: "docket.yml", sha: "file" }], truncated: false };
    if (path.endsWith("/file")) return { content: Buffer.from(config!).toString("base64"), encoding: "base64" };
    if (path.endsWith("permission")) return { user: author, permission: "admin" };
    if (path.includes("comments?")) return comments;
    if (path.includes("events?")) return [];
    return { title: "Test", body, state: "open", assignees: [], labels: labels?.map(name => ({ name })) };
  };
  return githubReader(repository, request, {
    managedIssues: () => [], linkedIssues: () => [], closingIssues: () => [], relatedPulls: () => [],
  }).inspect(42)!;
}

it("updates one invitation from live rules without changing manual eligibility", () => {
  const comments: Comment[] = [{ ...open, body: "/docket open self" }];
  const config = "version: 1\nagents: {exclude_labels: [starter]}\n" +
    "contributions: {description: human, ai_disclosure: required}";
  function refresh(labels?: string[]) {
    const snapshot = inspect(comments, "Original", config, labels);
    projectIssue(snapshot, (_, state, body) => {
      assert.equal(state, "available");
      comments[1] = { ...open, user: bot, id: 2, body };
    });
    return comments[1]!.body;
  }
  const allowed = refresh([]);
  assert.match(allowed, /Continue in Codex/);
  const restricted = refresh(["Starter"]);
  assert.match(restricted, /manual work/);
  assert.match(restricted, /own words/);
  assert.match(restricted, /disclosure/);
  assert.ok(restricted.indexOf("manual work") < restricted.indexOf("/docket claim"));
  assert.match(restricted, /72 hours/);
  assert.doesNotMatch(restricted, /Codex|Claude/);
  assert.equal(refresh(["Starter"]), restricted);
  assert.match(refresh(), /Cannot confirm issue labels/);
  assert.doesNotMatch(refresh(), /Codex|Claude/);
  assert.match(refresh([]), /Continue in Codex/);
  projectIssue(inspect([open], "Original", config, ["starter"]), (_, state, body) => {
    assert.equal(state, "ask");
    assert.match(body, /wait for assignment/);
    assert.doesNotMatch(body, /Codex|Claude/);
  });
});

it("recovers a lost POST response without duplicating a card or touching foreign labels", () => {
  const comments: Comment[] = [open];
  const labels = [{ name: "help wanted", description: null as string | null }];
  const active = [...labels];
  const calls: string[] = [];
  const read = (path: string) => path.includes("/issues/") ? active : labels;
  const send: Write = (path, method, data) => {
    calls.push(method + " " + path);
    if (path.endsWith("/comments")) {
      comments.push({ ...open, user: bot, id: 2, body: (data as { body: string }).body });
      throw new Error("Lost response");
    } else if (method === "PATCH") {
      comments[1]!.body = (data as { body: string }).body;
    } else if (method === "DELETE") {
      const name = decodeURIComponent(path.split("/").at(-1)!);
      active.splice(active.findIndex((entry) => entry.name === name), 1);
    } else if (path.includes("/issues/")) {
      const name = (data as { labels: string[] }).labels[0]!;
      active.push(labels.find((entry) => entry.name === name)!);
    } else {
      labels.push(data as typeof labels[number]);
    }
  };
  function reconcile(body?: string) {
    projectIssue(inspect(comments, body), publisher("acme/project", read, send));
  }
  assert.throws(() => reconcile(), /Lost response/);
  reconcile();
  assert.equal(comments.length, 2);
  assert.deepEqual(active.map((entry) => entry.name), ["help wanted", "docket:ask"]);
  calls.length = 0;
  reconcile();
  assert.deepEqual(calls, []);
  reconcile("Changed");
  assert.equal(inspect(comments, "Changed").facts.state, "changed");
  assert.deepEqual(active.map((entry) => entry.name), ["help wanted", "docket:attention"]);
  comments.push({ ...open, id: 3 });
  reconcile("Changed");
  assert.equal(inspect(comments, "Changed").facts.revision, 2);
  assert.equal(inspect(comments, "Changed").facts.state, "ask");
  comments.push({ ...open, id: 4, body: "/docket withdraw" });
  reconcile("Changed");
  assert.equal(active.length, 1);
  assert.equal(active[0]?.name, "help wanted");
  assert.equal(findCard(comments, 42)?.comment.id, 2);
  assert.equal(findCard([{ ...comments[1]!, user: author }], 42), undefined);
  assert.equal(findCard([{ ...open, user: bot, body: "<!-- docket:state garbage -->" }], 42), undefined);
  assert.throws(() => findCard([comments[1]!, comments[1]!], 42), /Conflicting/);
});

it("stops on label collisions and unconfirmed writes", () => {
  assert.throws(() => publisher("acme/project", () => [{ name: "docket:ask", description: null }]), /Reserved/);
  const publish = publisher("acme/project", () => [], () => {});
  assert.throws(() => projectIssue(inspect([open]), publish), /not confirmed/);
});

it("reuses the review thread and separates reports, provider checks and human decisions", () => {
  const snapshot = inspect([{ ...open, body: "/docket open\nAccept: Wait five seconds" }]);
  snapshot.facts.state = "bound";
  snapshot.facts.primary_pr = 87;
  const pr = { id: 8, number: 87, authorId: 1, created: 1, state: "open" as const,
    supported: true, draft: true, hosted: false };
  const sha = "a".repeat(40);
  const data = { id: 8, body: "", changed_files: 1, head: { sha }, created_at: at, draft: true, state: "open" };
  const check = { id: 1, app: { id: 2 }, name: "test", head_sha: sha, status: "completed",
    conclusion: "success", html_url: "https://github.com/acme/project/actions/runs/1" };
  const comments: Comment[] = [];
  let comparison: object | undefined;
  const reviews: object[] = [];
  const read = (path: string) => {
    if (path.includes("comments?")) return comments;
    if (path.includes("files?")) return [{ filename: "src/a", status: "added" }];
    if (path.includes("reviews?")) return reviews;
    if (path.includes("compare/") && comparison) return comparison;
    if (path.includes("compare/")) throw new Error("Old head unavailable");
    if (path.includes("check-runs?")) return { total_count: 1, check_runs: [check] };
    return data;
  };
  const updates: Array<{ status: string | null; body: string }> = [];
  const project = (policy = parsePolicy()) => projectReview("acme/project", snapshot, pr, policy,
    (number, status, body) => {
      assert.equal(number, 87);
      updates.push({ status, body });
    }, read);
  project();
  assert.equal(updates[0]?.status, "author");
  assert.match(updates[0]!.body, /1 file at/);
  assert.match(updates[0]!.body, /Wait five seconds/);
  assert.match(updates[0]!.body, /CI not evaluated/);
  data.draft = false;
  data.body = "## Evidence\n- TODO\n- TBD";
  project();
  const empty = updates.pop()!;
  assert.equal(empty.status, "author");
  assert.match(empty.body, /Report the requested observation or explain the limitation/);
  for (const text of ["Tests pass.\n\nNo local verification commands ran.", "TODO\n\nLocal verification commands passed: 2"]) {
    data.body = "## Evidence\nAgent observation — " + text;
    project();
    assert.equal(updates.pop()!.status, "author");
  }
  data.body = "## Evidence\n- TODO\n- Could not reproduce on Linux.";
  project();
  const limited = updates.pop()!;
  assert.equal(limited.status, "review");
  assert.match(limited.body, /Could not reproduce on Linux/);
  assert.match(limited.body, /limitations/);
  assert.doesNotMatch(limited.body, /TODO/);
  data.body = "## Evidence\nCount 0 to 2 @team";
  const policy = parsePolicy("version: 1\nchecks: [{ app_id: 2, name: test }]");
  check.status = "in_progress";
  project(policy);
  assert.equal(updates.pop()!.status, "checking");
  const repository = { full_name: "acme/project", private: false, default_branch: "main" };
  const issues = route("workflow_run", repository.full_name, {
    repository, action: "completed", workflow_run: { head_sha: sha, pull_requests: [{ number: pr.number }] },
  }, { managedIssues: () => [], linkedIssues: number => number === pr.number ? [snapshot.facts.issue] : [] });
  assert.deepEqual(issues, [snapshot.facts.issue]);
  check.status = "completed";
  project(policy);
  assert.equal(updates[1]?.status, "review");
  assert.match(updates[1]!.body, /Count 0 to 2/);
  assert.doesNotMatch(updates[1]!.body, /@team/);
  assert.match(updates[1]!.body, /actions\/runs\/1/);
  reviews.push({ user: { id: 3 }, state: "CHANGES_REQUESTED", submitted_at: new Date().toISOString(),
    commit_id: "b".repeat(40) });
  project(policy);
  assert.equal(updates[2]?.status, "author");
  assert.match(updates[2]!.body, /comparison unavailable/);
  comments.push({ ...open, body: "/docket ready", created_at: "2030-01-01T00:00:00Z", updated_at: "2030-01-01T00:00:00Z" });
  project(policy);
  assert.equal(updates[3]?.status, "review");
  data.body += "\n## Evidence\nconflict";
  project();
  assert.equal(updates[4]?.status, "attention");
  comments.push({ ...open, user: bot, id: 5, body: updates[4]!.body });
  data.body = "## Evidence\nObserved 2 retries";
  const delta = {
    html_url: "https://github.com/acme/project/compare/old...new", status: "ahead", total_commits: 2,
    files: [{ filename: "retry.ts", additions: 8, deletions: 1 }, { filename: "retry.test.ts", additions: 14, deletions: 0 }],
  };
  comparison = delta;
  project(policy);
  assert.match(updates.at(-1)!.body, /Changes since review/);
  assert.match(updates.at(-1)!.body, /2 commits/);
  assert.match(updates.at(-1)!.body, /retry.test.ts.*\+14.*-0/);
  comparison = { ...delta, files: Array(300).fill(delta.files[0]) };
  project(policy);
  assert.match(updates.at(-1)!.body, /first 5/);
  comparison = { ...delta, status: "diverged" };
  project(policy);
  assert.doesNotMatch(updates.at(-1)!.body, /2 commits/);
  snapshot.facts.state = "retired";
  project();
  assert.equal(updates.at(-1)?.status, null);
  assert.throws(() => latestChecks("root", sha, () => ({ total_count: 1, check_runs: [] })), /Incomplete/);
});

it("reports the failed operation and HTTP status without echoing credentials", () => {
  const temp = mkdtempSync(join(tmpdir(), "docket-denied-"));
  const path = process.env.PATH;
  try {
    writeFileSync(join(temp, "gh"), "#!/bin/sh\necho 'gh: private token (HTTP 403)' >&2\nexit 1\n", { mode: 0o755 });
    process.env.PATH = temp;
    assert.throws(() => write("repos/acme/project/issues/3/comments", "POST", { body: "secret" }), {
      message: "POST repos/acme/project/issues/3/comments failed (HTTP 403)",
    });
  } finally {
    process.env.PATH = path;
    rmSync(temp, { recursive: true, force: true });
  }
});

it("starts the missing check clock on the new head and quotes evidence as data", () => {
  const snapshot = inspect([open]);
  snapshot.facts.state = "bound";
  snapshot.facts.primary_pr = 87;
  const pr = { id: 8, number: 87, authorId: 1, created: 1, state: "open" as const,
    supported: true, draft: false, hosted: false };
  const data = { id: 8, body: "## Evidence\n\n```\n**Observed**\n@team\n```", changed_files: 0,
    head: { sha: "b".repeat(40) }, created_at: at, draft: false, state: "open" };
  const policy = parsePolicy("version: 1\nchecks: [{ app_id: 2, name: test }]");
  const comments: Comment[] = [];
  const read = (path: string) => {
    if (path.includes("comments?")) return comments;
    if (path.includes("files?") || path.includes("reviews?")) return [];
    if (path.includes("check-runs?")) return { total_count: 0, check_runs: [] };
    return data;
  };
  const render = (expected: string) => projectReview("acme/project", snapshot, pr, policy,
    (_, status, body) => {
      assert.equal(status, expected);
      assert.doesNotMatch(body, /\*\*Observed\*\*\s+@/);
      comments[0] = { ...open, user: bot, id: 5, body };
    }, read);
  render("checking");
  comments[0]!.body = comments[0]!.body.replace(/"head_since":"[^"]+"/, '"head_since":"' + at + '"');
  render("attention");
  data.head.sha = "c".repeat(40);
  render("checking");
});

it("retires missing invitations and disconnected PRs without posting to unmanaged work", async () => {
  const { repair } = await import("../../src/action/repair.js");
  const calls: number[] = [];
  const snapshot = inspect([open]);
  snapshot.pulls = [{ id: 8, number: 87, authorId: 1, created: 1, state: "open",
    supported: true, draft: true, hosted: false }];
  const comments: Comment[] = [];
  projectIssue(snapshot, (_, __, body) => comments.push({ ...open, user: bot, id: 9, body }));
  const read = (path: string) => path.includes("comments?") ? comments : { pull_request: {} };
  function publish(number: number, status: string | null, body: string) {
    assert.equal(status, null);
    assert.match(body, /Review retired on/);
    calls.push(number);
  }
  repair("acme/repo", 42, undefined, publish, () => []);
  assert.deepEqual(calls, []);
  repair("acme/repo", 42, inspect([open, ...comments]), publish, read);
  assert.deepEqual(calls, [87]);
  repair("acme/repo", 42, undefined, publish, read);
  assert.deepEqual(calls, [87, 87, 42]);
});

it("converges after a thousand deliveries across a hundred issue queues", () => {
  const cases = Array.from({ length: 100 }, (_, index) => {
    const comments: Comment[] = [open];
    const snapshot = inspect(comments);
    snapshot.facts.issue = index + 1;
    snapshot.facts.holder_id = index + 100;
    snapshot.facts.state = "owned";
    const labels = [{ name: "docket:owned", description: "Managed by Docket" }];
    let posts = 0;
    const publish = publisher("acme/project", () => labels, (_, method, payload) => {
      if (method === "POST") {
        posts++;
        comments.push({ ...open, user: bot, id: 2, body: (payload as { body: string }).body });
        if (index % 10 === 0) throw new Error("Throttled after POST");
      }
    });
    return { snapshot, publish, comments, count: () => posts };
  });
  let interrupted = 0;
  for (let delivery = 0; delivery < 1000; delivery++) {
    const entry = cases[(delivery * 73) % 100]!;
    try {
      projectIssue({ ...entry.snapshot, comments: [...entry.comments] }, entry.publish);
    } catch (error) {
      assert.match(String(error), /Throttled/);
      interrupted++;
    }
  }
  assert.equal(interrupted, 10);
  for (const [index, entry] of cases.entries()) {
    assert.equal(entry.count(), 1);
    assert.equal(findCard(entry.comments, index + 1)?.data.holder_id, index + 100);
  }
});

it("shows a self-service path and the outcomes the contributor must demonstrate", () => {
  const snapshot = inspect([{ ...open, body: [
    "/docket open self", "Goal: Respect Retry-After on HTTP 429", "Accept: Wait 5s",
    "Accept: Fall back on malformed input", "Exclude: API changes", "Review: Check limits",
    "Evidence: Use a fake clock to show zero retries at 4s and one at 5s",
  ].join("\n") }]);
  projectIssue(snapshot, (_, status, body) => {
    assert.equal(status, "available");
    assert.match(body, /Available for contribution/);
    assert.match(body, /- Wait 5s/);
    assert.match(body, /- Fall back on malformed input/);
    assert.match(body, /Exclude: API changes/);
    assert.match(body, /zero retries at 4s/);
    assert.match(body, /Review: Check limits/);
    assert.match(body, /docket grab acme\/project#42/);
    assert.match(body, /72 hours/);
    assert.ok(body.includes("https://github.com/acme/project/issues/42"));
    assert.match(body, /Wait for my approval before claiming or editing/);
  });
});

it("returns to review only when every blocking reviewer is requested again", () => {
  const snapshot = inspect([open]);
  snapshot.facts.state = "bound";
  snapshot.facts.primary_pr = 87;
  const pr = { id: 8, number: 87, authorId: 1, created: 1, state: "open" as const,
    supported: true, draft: false, hosted: false };
  const reviews = [3, 4].map(id => ({
    user: { id }, state: "CHANGES_REQUESTED", submitted_at: new Date().toISOString(), commit_id: null,
  }));
  function queue(ids: number[], draft = false) {
    let result;
    projectReview("acme/project", snapshot, pr, parsePolicy(), (_, status) => { result = status; }, path => {
      if (path.includes("reviews?")) return reviews;
      if (path.includes("?")) return [];
      return { id: 8, body: "## Evidence\nWaited 5s", changed_files: 0, head: { sha: "a".repeat(40) },
        requested_reviewers: ids.map(id => ({ id })), created_at: at, draft, state: "open" };
    });
    return result;
  }
  assert.equal(queue([3, 9]), "author");
  assert.equal(queue([3, 4]), "review");
  assert.equal(queue([3, 4], true), "author");
  assert.equal(queue([]), "author");
});

it("never substitutes a local statement for missing paths or trusted CI", () => {
  const snapshot = inspect([open]);
  snapshot.facts.state = "bound";
  snapshot.facts.primary_pr = 87;
  const pr = { id: 8, number: 87, authorId: 1, created: 1, state: "open" as const,
    supported: true, draft: false, hosted: false };
  const policy = parsePolicy("version: 1\nchecks: [{ app_id: 2, name: test }]");
  const sha = "a".repeat(40);
  const data = { id: 8, body: "## Evidence\nCI is green locally", changed_files: 1, head: { sha },
    created_at: at, draft: false, state: "open" };
  const check = { id: 1, name: "test", head_sha: sha, status: "completed", conclusion: "success",
    html_url: "https://github.com/acme/project/actions/runs/1" };
  let paths = false;
  let runs: object[] = [];
  const render = (expected: string) => projectReview("acme/project", snapshot, pr, policy,
    (_, status) => assert.equal(status, expected), path => {
      if (path.includes("comments?") || path.includes("reviews?")) return [];
      if (path.includes("files?")) {
        if (!paths) throw new Error("Unavailable");
        return [{ filename: "a", status: "added" }];
      }
      if (path.includes("check-runs?")) return { total_count: runs.length, check_runs: runs };
      return data;
    }, Date.parse(at));
  render("attention");
  paths = true;
  runs = [{ ...check, app: null }, { ...check, id: 2, app: { id: 99 } }];
  render("checking");
  const trusted = { ...check, id: 3, app: { id: 2 } };
  runs.push(trusted);
  render("review");
  runs.push({ ...trusted, id: 4 });
  render("attention");
  data.head.sha = "b".repeat(40);
  render("checking");
  runs = [trusted, trusted];
  render("checking");
});

it("refuses a concurrent body edit before posting a stale review decision", () => {
  const snapshot = inspect([open]);
  snapshot.facts.state = "bound";
  snapshot.facts.primary_pr = 87;
  const pr = { id: 8, number: 87, authorId: 1, created: 1, state: "open" as const,
    supported: true, draft: false, hosted: false };
  let reads = 0;
  let writes = 0;
  assert.throws(() => projectReview("acme/project", snapshot, pr, parsePolicy(), () => { writes++; }, path => {
    if (!path.endsWith("/pulls/87")) return [];
    return { id: 8, body: reads++ ? "" : "## Evidence\nCount 0 to 2", changed_files: 0,
      head: { sha: "a".repeat(40) }, created_at: at, draft: false, state: "open" };
  }), /changed during review/);
  assert.equal(writes, 0);
});

it("bounds the review card, preserves the reviewed SHA and rejects a replaced primary", () => {
  const snapshot = inspect([{ ...open, body: "/docket open\nAccept: Keep real counts\nReview: Check edge cases" }]);
  snapshot.facts.state = "bound";
  snapshot.facts.primary_pr = 87;
  const pr = { id: 8, number: 87, authorId: 1, created: 1, state: "open" as const,
    supported: true, draft: false, hosted: false };
  const reviewed = "b".repeat(40);
  const data = { id: 8, body: "## Evidence\nCount 2\n\nCould not run on Linux.", changed_files: 1,
    head: { sha: "a".repeat(40) }, created_at: at, draft: false, state: "open" };
  const comments: Comment[] = [];
  const render = (current = snapshot) => projectReview("acme/project", snapshot, pr, parsePolicy(),
    (_, status, body) => {
      assert.equal(status, "review");
      comments[0] = { ...open, user: bot, id: 9, body };
    }, path => {
      if (path.includes("comments?")) return comments;
      if (path.includes("files?")) return [{ filename: "src/a", status: "added" }];
      if (path.includes("reviews?")) return [reviewed, null].map(commit_id => ({
        user: { id: 3 }, state: "COMMENTED", submitted_at: at, commit_id,
      }));
      if (path.includes("compare/")) return null;
      return data;
    }, Date.parse(at), () => current);
  render();
  const body = comments[0]!.body;
  const [summary, history] = body.split("<details>");
  assert.match(summary!, /Ready for review.*PR #87 → #42/);
  assert.match(summary!, /freshness unknown/);
  assert.match(summary!, /Reported limitations.*Could not run on Linux/);
  assert.match(summary!, /Reviewer decides.*Check edge cases/);
  assert.match(summary!, /comparison unavailable/);
  assert.doesNotMatch(summary!, /Keep real counts/);
  assert.ok(history!.includes(reviewed));
  assert.match(history!, /Keep real counts/);
  render();
  assert.equal(comments[0]!.body, body);
  assert.throws(() => render({ ...snapshot, facts: { ...snapshot.facts, primary_pr: 88 } }), /Invitation changed/);
  data.body = "## Evidence\n\n```\n</details> @team [inject](file:///x) \u202e" + "*".repeat(50000) + "\n```";
  render();
  const hostile = comments[0]!.body;
  assert.ok(hostile.length < 10000);
  assert.doesNotMatch(hostile, /@team|\[inject\]|\u202e/);
  assert.equal(hostile.split("</details>").length, 2);
});
