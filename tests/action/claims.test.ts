import { it } from "node:test";
import assert from "node:assert/strict";
import { adjudicate } from "../../src/action/claims.js";
import { projectIssue } from "../../src/action/project.js";
import { githubReader } from "../../src/github/read.js";
import type { Comment } from "../../src/core/history.js";

const owner = { id: 1, login: "sam", type: "User" };
const lee = { id: 2, login: "lee", type: "User" };
const bot = { id: 41898282, login: "github-actions[bot]", type: "Bot" };

function fixture(hoursAgo = 0) {
  const at = Date.now() - hoursAgo * 3600000;
  let id = 0;
  const threads = new Map<number, Comment[]>([[1, []], [2, []]]);
  let assignees: typeof lee[] = [];
  let outage = false;
  function comment(issue: number, user: typeof owner, body: string) {
    const time = new Date(at + id * 10).toISOString();
    const item = { id: ++id, user, body, created_at: time, updated_at: time };
    threads.get(issue)!.push(item);
    return { action: "created", issue: { number: issue }, comment: item };
  }
  const source = githubReader("acme/repo", (path) => {
    if (path.endsWith("repo")) return { id: 9, private: false, default_branch: "main" };
    if (path.endsWith("main")) return { tree: [], truncated: false };
    if (path.endsWith("permission")) return { user: owner, permission: "admin" };
    if (path.includes("comments?")) return threads.get(Number(path.split("/")[4]));
    if (path.includes("events?")) return [];
    return { title: "Test", body: "Count files", state: "open", assignees };
  }, {
    managedIssues() { if (outage) throw new Error("Offline"); return [1, 2]; },
    relatedPulls: () => [], linkedIssues: () => [], closingIssues: () => [],
  });
  function run(delivery: ReturnType<typeof comment>) {
    const number = delivery.issue.number;
    const state = adjudicate(source, number, delivery)!;
    projectIssue(state, (issue, _status, body) => {
      const current = threads.get(issue)!.find((item) => item.user.id === bot.id);
      if (current) current.body = body;
      else comment(issue, bot, body);
    });
    return source.inspect(number)!.facts;
  }
  for (const n of [1, 2]) run(comment(n, owner, "/docket open self"));
  return { comment, run, threads, assign() { assignees = [owner]; }, fail() { outage = true; } };
}

it("serializes competing claims, repeated deliveries, renewal and a repository limit", () => {
  const { run, comment, threads, assign } = fixture();
  const first = comment(1, lee, "/docket claim");
  const second = comment(1, owner, "/docket claim");
  const won = run(first);
  assert.equal(won.holder_id, lee.id);
  assert.equal(run(second).holder_id, lee.id);
  assert.equal(run(first).expires_at, won.expires_at);
  assert.equal(run(comment(2, lee, "/docket claim")).state, "available");
  const renewed = run(comment(1, lee, "/docket renew"));
  assert.equal(Date.parse(renewed.expires_at!) - Date.parse(won.expires_at!), 72 * 3600000);
  assert.equal(run(comment(1, lee, "/docket renew")).expires_at, renewed.expires_at);
  assert.equal(run(comment(1, lee, "/docket release")).state, "available");
  assert.equal(run(second).state, "available");
  assert.equal(threads.get(1)!.filter((item) => item.user.type === "Bot").length, 1);
  assign();
  assert.equal(run(comment(1, lee, "/docket claim")).holder_id, owner.id);
});

it("leaves expired, edited or unconfirmed requests without a grant", () => {
  const expired = fixture(73);
  assert.equal(expired.run(expired.comment(1, lee, "/docket claim")).state, "available");
  const { run, comment, fail } = fixture();
  const edited = comment(1, lee, "/docket claim");
  edited.comment.updated_at = "2024-01-01T00:00:00Z";
  assert.equal(run(edited).holder_id, null);
  fail();
  assert.throws(() => run(comment(2, lee, "/docket claim")), /Offline/);
});
