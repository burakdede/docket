import { it } from "node:test";
import assert from "node:assert/strict";
import { Command } from "commander";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { api, githubReader } from "../../src/github/read.js";
import { registerReads } from "../../src/github/commands.js";
import { replay, type History } from "../../src/core/history.js";
import { nextAction } from "../../src/core/decision.js";
import { evaluateAccess, parsePolicy } from "../../src/core/policy.js";

const owner = { id: 1, login: "sam", type: "User" };
const lee = { id: 2, login: "lee", type: "User" };
function comment(id: number, body: string, user = owner) {
  const at = new Date(id * 1000).toISOString();
  return { id, user, body, created_at: at, updated_at: at };
}
const history: History = {
  title: "Test", body: "Count files", closedAt: 0, comments: [], policy: parsePolicy(),
  mayManage: (actor) => actor.id === owner.id,
  participant: (login) => login === lee.login ? lee : undefined,
  assigned: null,
};
const open = comment(1, "/docket open");
const assign = comment(2, "/docket assign @lee");
const update = comment(4, "/docket open\nGoal: New goal");

it("replays ordered, unedited maintainer decisions and requires fresh holder acceptance", () => {
  const comments = [assign, open, open, comment(3, "/docket accept", lee), update];
  const state = replay({ ...history, comments });
  assert.equal(state?.revision, 2);
  assert.equal(state?.changed, true);
  assert.equal(state?.grant?.holder.id, 2);
  const accepted = replay({ ...history, comments: [...comments, comment(5, "/docket accept", lee)] });
  assert.equal(accepted?.changed, false);
  assert.equal(replay({ ...history, comments: [
    { ...open, updated_at: update.updated_at }, comment(3, "/docket open", lee),
    comment(5, "/docket open", { ...owner, type: "Bot" }),
  ] }), undefined);
  assert.equal(replay({ ...history, comments, closedAt: 5000 }), undefined);
});

it("respects pause, release, withdrawal and explicit primary selection", () => {
  function run(...bodies: string[]) {
    return replay({ ...history, comments: [open, ...bodies.map((body, i) => comment(i + 2, "/docket " + body))] });
  }
  assert.equal(run("pause", "assign @lee")?.grant, null);
  assert.equal(run("pause", "resume", "assign @lee", "primary #5")?.confirmedPrimary, 5);
  assert.equal(run("assign @lee", "primary #5", "release taking over")?.grant, null);
  assert.equal(run("withdraw", "resume")?.retired, true);
  assert.equal(run("withdraw", "open")?.revision, 2);
  assert.equal(replay({ ...history, comments: [open, assign, comment(3, "/docket release", lee)] })?.grant, null);
});

const repo = "acme/project";
const meta = { id: 12, private: false, default_branch: "main" };
const links = {
  managedIssues: () => [42],
  linkedIssues: () => [42],
  closingIssues: () => [{ number: 42, repository: { nameWithOwner: repo } }],
  relatedPulls: () => [87],
};
function request(path: string) {
  const routes: Record<string, unknown> = {
    "": meta,
    "/git/trees/main": { truncated: false, tree: [{ path: ".github", sha: "tree" }] },
    "/git/trees/tree": { truncated: false, tree: [{ path: "docket.yml", sha: "file" }] },
    "/git/blobs/file": { content: Buffer.from("version: 1").toString("base64"), encoding: "base64" },
    "/issues/42": { title: "Count", body: "Test", state: "open", assignees: [lee] },
    "/issues/42/comments?per_page=100": [open, assign, comment(3, "Ready", lee)],
    "/issues/42/events?per_page=100": [{ event: "assigned", created_at: assign.created_at, assignee: lee }],
    "/collaborators/sam/permission": { user: owner, permission: "write" },
    "/pulls/87": { id: 88, number: 87, user: lee, state: "open", draft: true, merged: false,
      created_at: update.created_at, base: { ref: "main" } },
  };
  return routes[path.slice(("repos/" + repo).length)];
}

it("resolves current ID, policy and the sole closing target", () => {
  const reader = githubReader(repo, request, links);
  const data = reader.inspect(42);
  assert.equal(data?.facts.state, "bound");
  assert.equal(data?.facts.primary_pr, 87);
  assert.equal(data?.facts.holder_id, lee.id);
  assert.throws(() => githubReader(repo, () => ({ ...meta, private: true }), links));
  const revoked = githubReader(repo, (path) => path.endsWith("permission")
    ? { user: lee, permission: "admin" } : request(path), links);
  assert.equal(revoked.inspect(42), undefined);
});

it("applies the same assistance restriction regardless of host identity", () => {
  const host = { id: "host:lee", labels: ["Mentorship"] };
  const reader = githubReader(repo, path => path.endsWith("/issues/42")
    ? { ...request(path) as object, labels: host.labels.map(name => ({ name })) } : request(path), links);
  const { facts } = reader.inspect(42)!;
  const excluded = ["mentorship"];
  assert.deepEqual(evaluateAccess(facts.labels, "agent", excluded), evaluateAccess(host.labels, "agent", excluded));
  assert.equal(evaluateAccess(facts.labels, "manual", excluded).allowed, true);
  assert.equal(nextAction(facts, owner.id, Date.now()), "OTHER");
  assert.equal(nextAction(facts, lee.id, Date.now()), "RESUME");
});

it("stops reads with one safe policy diagnostic before inspecting an issue", async (t) => {
  const previous = process.exitCode;
  const output = t.mock.method(console, "log", () => {});
  const bad = Buffer.from("version: 1\ncontributions: {description: private-value}").toString("base64");
  try {
    for (const args of [["inspect", repo + "#42"], ["list", repo]]) {
      const program = new Command();
      registerReads(program, () => githubReader(repo, path => path.endsWith("/blobs/file")
        ? { content: bad, encoding: "base64" } : request(path), links), () => lee);
      await program.parseAsync(["node", "docket", ...args, "--json"]);
      const result = JSON.parse(output.mock.calls.at(-1)!.arguments[0]);
      assert.equal(result.action, "STOP");
      assert.match(result.reason, /contributions\.description/);
      assert.doesNotMatch(result.reason, /private-value/);
      assert.equal(process.exitCode, 5);
    }
    assert.equal(output.mock.callCount(), 2);
  } finally {
    process.exitCode = previous;
  }
});

it("renders CLI reads and refuses unknown inputs and missing credentials", async (t) => {
  const previous = process.exitCode;
  const output = t.mock.method(console, "log", () => {});
  t.mock.method(console, "error", () => {});
  const program = new Command();
  registerReads(program, () => githubReader(repo, request, links), () => lee);
  const run = (...args: string[]) => program.parseAsync(["node", "docket", ...args]);
  try {
    await run("inspect", "acme/project#42", "--json");
    assert.equal(JSON.parse(output.mock.calls[0]!.arguments[0]).action, "RESUME");
    await run("inspect", "acme/project#42");
    await run("list", repo);
    await run("list", repo, "--state", "bound", "--json");
    assert.equal(JSON.parse(output.mock.calls[3]!.arguments[0]).issues.length, 1);
    await run("inspect", "invalid", "--json");
    assert.equal(process.exitCode, 2);
    await run("list", "invalid");
    assert.equal(process.exitCode, 2);
    await run("inspect", "acme/project#999");
    assert.equal(process.exitCode, 5);
  } finally {
    process.exitCode = previous;
  }
});

it("flattens GitHub pages and rejects a failed process", () => {
  const dir = mkdtempSync(join(tmpdir(), "docket-api-"));
  const path = process.env.PATH;
  try {
    const file = join(dir, "gh");
    writeFileSync(file, "#!/bin/sh\necho '[[1],[2]]'\n", { mode: 0o755 });
    process.env.PATH = dir;
    assert.deepEqual(api("test", true), [1, 2]);
    writeFileSync(file, "#!/bin/sh\nexit 1\n");
    assert.throws(() => api("test"), /failed/);
  } finally {
    process.env.PATH = path;
    rmSync(dir, { recursive: true, force: true });
  }
});

it("retains the sponsor when a provider replaces them and rejects unrelated bot PRs", () => {
  const agent = { id: 33, login: "agent[bot]", type: "Bot" };
  const confirmation = comment(6, "/docket primary #87");
  const discussion = [open, comment(3, "Ready", lee)];
  let sender = agent;
  let sponsor = true;
  function read(path: string) {
    if (path.endsWith("issues/42")) return { ...request(path) as object, assignees: [agent] };
    if (path.endsWith("pulls/87")) return { ...request(path) as object, user: sender };
    if (path.includes("comments?")) return discussion;
    if (path.includes("events?")) return [
      ...(sponsor ? [{ event: "assigned", created_at: assign.created_at, assignee: lee }] : []),
      { event: "assigned", created_at: comment(3, "").created_at, assignee: agent },
    ];
    return request(path);
  }
  const inspect = () => githubReader(repo, read, links).inspect(42)!;
  assert.equal(inspect().facts.state, "attention");
  discussion.push(confirmation);
  assert.equal(inspect().facts.state, "bound");
  assert.deepEqual(inspect().ownership.binding, { id: 88, authorId: agent.id, sponsorId: lee.id });
  sender = { ...agent, id: 77 };
  assert.equal(inspect().facts.state, "attention");
  sender = agent;
  sponsor = false;
  assert.equal(inspect().facts.state, "attention");
});

it("shows real project labels and the invitation mode without guessing a task type", async (t) => {
  const output = t.mock.method(console, "log", () => {});
  const program = new Command();
  const read = (path: string) => {
    if (path.endsWith("issues/42")) return { title: "Retry", body: "Wait after 429", state: "open",
      assignees: [], labels: [{ name: "bug" }, { name: "docket:available" }] };
    if (path.includes("comments?")) return [comment(1, "/docket open self")];
    return request(path);
  };
  registerReads(program, () => githubReader(repo, read, { ...links, relatedPulls: () => [] }));
  const run = (...args: string[]) => program.parseAsync(["node", "docket", "list", repo, ...args]);
  await run("--state", "available");
  assert.match(output.mock.calls.flatMap(call => call.arguments).join("\n"), /#42  Retry\n +bug · Self-service/);
  await run("--state", "available", "--json");
  assert.deepEqual(JSON.parse(output.mock.calls.at(-1)!.arguments[0]).issues[0].labels, ["bug"]);
  await run("--state", "owned");
  assert.match(output.mock.calls.at(-1)!.arguments[0], /No matching invitations/);
});

it("stops a shortlist after live matches, skipping stale claims and other labels", async t => {
  const output = t.mock.method(console, "log", () => {});
  const program = new Command();
  const visited: number[] = [];
  const read = (path: string) => {
    const number = Number(path.match(/issues\/(\d+)/)?.[1]);
    if (!number) return request(path);
    if (path.endsWith("/events?per_page=100")) return [];
    if (path.includes("comments?")) return [comment(1, "/docket open self")];
    visited.push(number);
    return { title: "Retry", body: "Wait after 429", state: "open", assignees: number === 1 ? [lee] : [],
      labels: [{ name: number === 2 ? "docs" : "bug" }, { name: "docket:available" }] };
  };
  registerReads(program, () => githubReader(repo, read, {
    ...links, relatedPulls: () => [], managedIssues: () => [1, 2, 3, 4, 5],
  }));
  await program.parseAsync(["node", "docket", "list", repo, "--state", "available", "--label", "bug", "--limit", "2", "--json"]);
  const result = JSON.parse(output.mock.calls.at(-1)!.arguments[0]);
  assert.deepEqual(result.issues.map((issue: { issue: number }) => issue.issue), [3, 4]);
  assert.deepEqual(visited, [1, 2, 3, 4]);
});

it("shows the next step on a terminal and preserves explicit Markdown and JSON", async t => {
  const tty = process.stdout.isTTY;
  const colors = process.env.NO_COLOR;
  const output = t.mock.method(console, "log", () => {});
  const program = new Command();
  const run = async (...args: string[]) => {
    await program.parseAsync(["node", "docket", ...args]);
    return String(output.mock.calls.at(-1)!.arguments[0]);
  };
  try {
    Object.defineProperty(process.stdout, "isTTY", { value: true, configurable: true });
    process.env.NO_COLOR = "1";
    registerReads(program, () => githubReader(repo, request, links), () => lee);
    const view = await run("inspect", repo + "#42");
    assert.match(view, /docket resume acme\/project#42/);
    assert.match(view, /PR #87/);
    assert.doesNotMatch(view, /\x1b|\*\*/);
    assert.match(await run("list", repo), /acme\/project.*1 invitation/);
    assert.match(await run("inspect", repo + "#42", "--format", "markdown"), /\*\*RESUME\*\*/);
    assert.equal(JSON.parse(await run("inspect", repo + "#42", "--json")).action, "RESUME");
  } finally {
    Object.defineProperty(process.stdout, "isTTY", { value: tty, configurable: true });
    if (colors === undefined) delete process.env.NO_COLOR;
    else process.env.NO_COLOR = colors;
  }
});

it("wraps narrow briefs and removes terminal controls from project text", async () => {
  const { terminalIssue, terminalList } = await import("../../src/ui/invitations.js");
  const original = githubReader(repo, request, links).inspect(42)!.facts;
  const issue = {
    ...original, state: "available" as const, holder_login: null, primary_pr: null,
    goal: "Retry after 429\x1b[2J", acceptance: ["Preserve existing behavior when the delay is invalid"],
    exclude: ["New APIs"], review: "Check limits", labels: ["bug\x1b[2J"], related_prs: [8],
  };
  const brief = terminalIssue(repo, issue, "ASK", 40);
  assert.match(brief, /Accept\n    Preserve existing behavior when the\n    delay is invalid/);
  assert.match(brief, /\/docket claim/);
  assert.doesNotMatch(brief + terminalList(repo, [issue, original]), /\x1b\[2J/);
  assert.match(terminalIssue(repo, original, "OTHER"), /Coordinate with the owner/);
  assert.match(terminalIssue(repo, original, "STOP"), /Reason/);
});
