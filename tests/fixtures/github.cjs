#!/usr/bin/env node
const fs = require("node:fs");
const store = process.env.FIXTURE_STATE || "state.json";
const state = JSON.parse(fs.readFileSync(store));
const args = process.argv.slice(2);
const method = args[args.indexOf("--method") + 1];
const path = args.find((value) => value.startsWith("repos/"))?.split("?")[0].slice("repos/acme/project".length);
const actor = { id: 2, login: "lee", type: "User" };
const date = "2026-01-03T00:00:00Z";
const bot = { id: 41898282, login: "github-actions[bot]", type: "Bot" };
const query = args.find((arg) => arg.startsWith("query="));
let result;
if (args.includes("user")) result = actor;
else if (query) {
  const number = query.includes("closedByPullRequestsReferences") ? 87 : 42;
  const nodes = query.includes("reviewThreads") ? [true, false].map(isResolved => ({
    isResolved, path: isResolved ? "resolved.ts" : "count.ts",
    comments: { nodes: [{ body: "Show the count", url: "https://github.com/acme/project/pull/87" }] },
  })) : !state.linked || query.includes("DISCONNECTED_EVENT") ? [] :
    [{ number, repository: { nameWithOwner: "acme/project" } }];
  result = { data: { repository: { target: { page: { nodes, pageInfo: { hasNextPage: false, endCursor: null } } } } } };
} else if (method === "GET") {
  result = {
    "": { id: 123, private: false, default_branch: "main" },
    "/commits/main": { sha: state.base },
    "/git/trees/main": { tree: state.policy ? [{ path: ".github", sha: "tree" }] : [], truncated: false },
    "/git/trees/tree": { tree: [{ path: "docket.yml", sha: "policy" }], truncated: false },
    "/git/blobs/policy": { content: Buffer.from(state.policy ?? "").toString("base64"), encoding: "base64" },
    "/collaborators/sam/permission": { permission: "write", user: state.owner },
    "/collaborators/guest/permission": { permission: "read", user: { id: 8, login: "guest", type: "User" } },
    "/issues/42": { title: "Count files", body: "Include staged files", state: "open", assignees: [actor], labels: state.issueLabels },
    "/issues/42/events": [{ event: "assigned", created_at: "2026-01-02T00:00:00Z", assignee: actor }],
    "/issues/87": { pull_request: {} },
    "/pulls/87": { id: 300, number: 87, user: actor, state: "open", merged: false, created_at: date,
      draft: state.draft, base: { ref: "main" }, head: { sha: state.head ?? "a".repeat(40), ref: "fix-count", repo: { full_name: "lee/project" } }, body: state.body, changed_files: 1 },
    ["/compare/" + state.base + "..." + state.head]: {
      status: "ahead", files: [{ filename: "new.txt", status: "added" }],
    },
    "/pulls/87/files": [{ filename: "count.ts", status: "added" }],
    "/pulls/87/reviews": state.requested ? [{ user: { id: 4 }, state: "CHANGES_REQUESTED", body: "Include ignored files",
      submitted_at: new Date(Date.now() - 60000).toISOString(), commit_id: state.head ? state.base : null }] : [],
    "/labels": state.labels,
    "/issues/42/comments": state.issue,
    "/issues/87/comments": state.pr,
    "/issues/42/labels": state.issueLabels,
    "/issues/87/labels": state.prLabels,
  }[path];
  if (result === undefined) process.exit(1);
  if (args.includes("--slurp")) result = [result];
} else {
  const data = args.includes("--input") ? JSON.parse(fs.readFileSync(0)) : {};
  const labels = path.startsWith("/issues/42/") ? state.issueLabels : state.prLabels;
  if (path === "/labels") state.labels.push(data);
  else if (path.endsWith("/reactions")) state.receipts.push(path + ":" + data.content);
  else if (method === "PATCH") {
    const comment = [...state.issue, ...state.pr].find((item) => item.id === Number(path.split("/").pop()));
    if (comment.user.id !== bot.id) process.exit(1);
    comment.body = data.body;
  } else if (path.endsWith("/comments")) {
    const thread = path.includes("/42/") ? state.issue : state.pr;
    thread.push({ id: ++state.last, user: bot, body: data.body, created_at: date, updated_at: date });
  } else if (method === "DELETE") {
    const index = labels.findIndex((entry) => entry.name === decodeURIComponent(path.split("/").pop()));
    if (index < 0) process.exit(1);
    labels.splice(index, 1);
  } else if (path.endsWith("/labels")) labels.push(state.labels.find((item) => item.name === data.labels[0]));
  else process.exit(1);
  fs.writeFileSync(store, JSON.stringify(state));
  result = {};
}
console.log(JSON.stringify(result));
