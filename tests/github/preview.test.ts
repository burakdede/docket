import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createProgram } from "../../src/cli.js";
import { formatPreview, preview } from "../../src/github/preview.js";

const issue = {
  url: "https://github.com/acme/widget/issues/42",
  repository: { nameWithOwner: "acme/widget" },
  assignees: { totalCount: 1, nodes: [{ login: "lee" }] },
};

function pull(number: number, login: string) {
  return {
    url: `https://github.com/acme/widget/pull/${number}`,
    state: "OPEN",
    author: { login },
    isDraft: true,
    createdAt: "2026-12-01T10:00:00Z",
    updatedAt: "2026-12-01T11:00:00Z",
    statusCheckRollup: null,
    closingIssuesReferences: { totalCount: 1, nodes: [issue] },
  };
}

function page(nodes: unknown[], endCursor: string | null = null) {
  const pageInfo = { endCursor, hasNextPage: !!endCursor };
  return { data: { repository: { isPrivate: false, pullRequests: { nodes, pageInfo } } } };
}

describe("preview", () => {
  it("writes one CLI result and keeps GitHub errors and credentials out of output", async () => {
    const path = process.env.PATH;
    const dir = mkdtempSync(join(tmpdir(), "docket-preview-"));
    try {
      const fixture = JSON.stringify(page([pull(1, "Lee")]));
      const gh = join(dir, "gh");
      writeFileSync(gh, `#!/bin/sh\necho '${fixture}'\n`, { mode: 0o755 });
      const run = (...args: string[]) => spawnSync(process.execPath, ["dist/cli.js", "preview", ...args], {
        encoding: "utf8", env: { ...process.env, PATH: dir },
      });
      process.env.PATH = dir;
      await createProgram().parseAsync(["node", "docket", "preview", "acme/widget"]);
      const report = run("acme/widget", "--json");
      assert.equal(report.status, 0);
      assert.equal(JSON.parse(report.stdout).linked, 1);
      assert.match(run("acme/widget").stdout, /PRs examined  1/);
      assert.equal(run("acme/widget", "--limit", "0").status, 2);
      writeFileSync(gh, "#!/bin/sh\necho sensitive >&2\nexit 1\n");
      const failed = run("acme/widget");
      assert.equal(failed.status, 5);
      assert.doesNotMatch(failed.stdout + failed.stderr, /sensitive/);
    } finally {
      process.env.PATH = path;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("uses only GitHub reads, includes drafts and limits the final page", () => {
    const calls: string[][] = [];
    const result = preview("acme/widget", 3, (args) => {
      calls.push(args);
      if (calls.length === 1) return page([pull(1, "Lee"), pull(2, "Pat")], "more");
      return page([{ ...pull(3, "Jo"), closingIssuesReferences: null }]);
    });
    assert.equal(calls.length, 2);
    for (const args of calls) {
      assert.deepEqual(args.slice(0, 4), ["api", "graphql", "--hostname", "github.com"]);
      assert.match(args[5]!, /^query=query/);
      assert.doesNotMatch(args[5]!, /mutation/);
    }
    assert.ok(calls[1]?.includes("first=1"));
    assert.ok(calls[1]?.includes("after=more"));
    assert.equal(result.linked, 2);
    assert.deepEqual(result.competing, [issue.url]);
    assert.deepEqual(result.differentAssignees, [pull(2, "Pat").url]);
    assert.deepEqual(result.gaps, [pull(3, "Jo").url]);
    assert.match(formatPreview(result), /Current assignments/);
  });

  it("distinguishes incomplete and foreign data from competing work", () => {
    const missing = pull(2, "Jo");
    missing.closingIssuesReferences.totalCount = 2;
    const foreign = pull(3, "Pat");
    foreign.closingIssuesReferences.nodes = [{ ...issue, repository: { nameWithOwner: "other/widget" } }];
    const result = preview("acme/widget", undefined, (args) => {
      assert.ok(args.includes("first=50"));
      return page([pull(1, "Lee"), missing, foreign]);
    });
    assert.deepEqual(result.gaps, [missing.url]);
    assert.equal(result.linked, 1);
    assert.match(formatPreview(result), /No conflicts/);
    assert.throws(() => preview("acme/widget", 1, () => page([], "more")), /Incomplete/);
    assert.throws(() => preview("acme/widget", 1, () => ({ errors: [{}] })));
  });
});
