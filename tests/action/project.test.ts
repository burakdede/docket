import assert from "node:assert/strict";
import { it } from "node:test";
import { projectIssue, publisher, type Snapshot, type Write } from "../../src/action/project.js";
import { findCard } from "../../src/core/card.js";
import type { Comment } from "../../src/core/history.js";
import { githubReader } from "../../src/github/read.js";

const author = { id: 1, login: "sam", type: "User" };
const bot = { id: 41898282, login: "github-actions[bot]", type: "Bot" };
const at = "2026-01-01T00:00:00Z";
const open = { id: 1, body: "/docket open", user: author, created_at: at, updated_at: at };
function inspect(comments: Comment[], body = "Original"): Snapshot {
  const repository = "acme/project";
  const request = (path: string) => {
    if (path.endsWith("project")) return { id: 1, private: false, default_branch: "main" };
    if (path.endsWith("main")) return { tree: [], truncated: false };
    if (path.endsWith("permission")) return { user: author, permission: "admin" };
    if (path.includes("comments?")) return comments;
    if (path.includes("events?")) return [];
    return { title: "Test", body, state: "open", assignees: [] };
  };
  return githubReader(repository, request, {
    managedIssues: () => [], linkedIssues: () => [], closingIssues: () => [], relatedPulls: () => [],
  }).inspect(42)!;
}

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
