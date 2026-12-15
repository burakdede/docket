import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { relationships } from "../../src/github/relationships.js";

const repository = "acme/project";
const item = (number: number, nameWithOwner = repository) => ({ number, repository: { nameWithOwner } });

function page(nodes: unknown[], endCursor: string | null = null) {
  return { nodes, pageInfo: { hasNextPage: !!endCursor, endCursor } };
}

it("paginates both directions and keeps foreign targets out of mutation queues", () => {
  const api = relationships(repository, (args) => {
    const query = args[1]!;
    if (query.includes("issues(")) return { data: { repository: { page: page([item(42)]) } } };
    let result = page([item(87)]);
    if (query.includes("timelineItems")) result = page([{ subject: item(17), source: {} }]);
    if (query.includes("closingIssues")) {
      result = args.includes("cursor=next") ? page([item(88, "other/project")]) : page([item(42)], "next");
    }
    return { data: { repository: { target: { page: result } } } };
  });
  assert.deepEqual(api.linkedIssues(87), [42, 17]);
  assert.deepEqual(api.relatedPulls(42), [87]);
  assert.deepEqual(api.managedIssues(), [42]);
  assert.equal(api.closingIssues(87).length, 2);
  const shortlist = relationships(repository, args => {
    assert.match(args[1]!, /labels:\["docket:available"\]/);
    return { data: { repository: { page: page([item(42)]) } } };
  });
  assert.deepEqual(shortlist.managedIssues("available"), [42]);
});

it("rejects partial, malformed and repeating responses", () => {
  const response = { data: { repository: { page: page([], "repeat") } } };
  assert.throws(() => relationships(repository, () => response).managedIssues(), /Incomplete/);
  assert.throws(() => relationships(repository, () => ({ ...response, errors: [{}] })).managedIssues());
  assert.throws(() => relationships(repository, () => ({})).linkedIssues(42));
  assert.throws(() => relationships("../bad"));
});

it("runs the standalone Action without checking out contributor code", () => {
  const dir = mkdtempSync(join(tmpdir(), "docket-action-"));
  try {
    const env = {
      GITHUB_REPOSITORY: repository,
      GITHUB_EVENT_NAME: "issue_comment",
      GITHUB_EVENT_PATH: join(dir, "event.json"),
      GITHUB_OUTPUT: join(dir, "output"),
      INPUT_TOKEN: "private",
    };
    const run = (file: string) => spawnSync(process.execPath, [file], { env, encoding: "utf8" });
    writeFileSync(env.GITHUB_EVENT_PATH, JSON.stringify({
      repository: { full_name: repository, private: false, default_branch: "main" },
      issue: { number: 42 }, comment: { body: "issues=[999]" },
    }));
    assert.equal(run("action/index.mjs").status, 0);
    assert.equal(readFileSync(env.GITHUB_OUTPUT, "utf8"), "issues=[42]\n");
    env.GITHUB_REPOSITORY = "wrong/project";
    const failed = run("action/index.mjs");
    assert.equal(failed.status, 1);
    assert.doesNotMatch(failed.stderr, /private/);
    assert.equal(readFileSync(env.GITHUB_OUTPUT, "utf8"), "issues=[42]\n");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it("reads authenticated relationships through the GitHub CLI", () => {
  const dir = mkdtempSync(join(tmpdir(), "docket-gh-"));
  const path = process.env.PATH;
  try {
    const data = JSON.stringify({ data: { repository: { page: page([item(42)]) } } });
    writeFileSync(join(dir, "gh"), `#!/bin/sh
test "$1 $2 $3 $4" = "api graphql --hostname github.com" || exit 1
echo '${data}'
`, { mode: 0o755 });
    process.env.PATH = dir;
    assert.deepEqual(relationships(repository).managedIssues(), [42]);
  } finally {
    process.env.PATH = path;
    rmSync(dir, { recursive: true, force: true });
  }
});
