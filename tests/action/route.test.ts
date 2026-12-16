import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { route } from "../../src/action/route.js";

const repository = { full_name: "acme/project", private: false, default_branch: "main" };
const issue = { number: 42 };
const pr = { number: 87 };
const targets = {
  linkedIssues: (number: number) => number === 87 ? [42, 17] : [],
  managedIssues: () => [42, 17, 42],
};
function resolve(name: string, payload: object) {
  return route(name, repository.full_name, { repository, ...payload }, targets);
}

describe("Action routing", () => {
  it("uses the issue number for all writers and includes previous links", () => {
    assert.deepEqual(resolve("issues", { issue }), [42]);
    assert.deepEqual(resolve("issue_comment", { issue }), [42]);
    assert.deepEqual(resolve("issue_comment", { issue: { ...pr, pull_request: {} } }), [17, 42]);
    assert.deepEqual(resolve("pull_request_target", { pull_request: pr }), [17, 42]);
    for (const name of ["check_run", "workflow_run"]) {
      assert.deepEqual(resolve(name, { [name]: { pull_requests: [pr, pr, { number: 90 }] } }), [17, 42]);
    }
    assert.deepEqual(resolve("pull_request_target", { pull_request: { number: 1 } }), []);
  });

  it("refreshes project label changes but ignores Docket status churn", () => {
    for (const action of ["labeled", "unlabeled"]) {
      const change = { issue, action };
      assert.deepEqual(resolve("issues", { ...change, label: { name: "starter" } }), [42]);
      assert.deepEqual(resolve("issues", { ...change, label: { name: "docket:owned", description: "Managed by Docket" } }), []);
      assert.deepEqual(resolve("issues", change), [42]);
    }
  });

  it("only refreshes the managed set on repair or default branch changes", () => {
    assert.deepEqual(resolve("schedule", {}), [17, 42]);
    assert.deepEqual(resolve("workflow_dispatch", {}), [17, 42]);
    assert.deepEqual(resolve("push", { ref: "refs/heads/main" }), [17, 42]);
    assert.deepEqual(resolve("push", { ref: "refs/heads/other" }), []);
    assert.deepEqual(resolve("pull_request", { pull_request: pr }), []);
  });

  it("rejects foreign, incomplete and private events", () => {
    assert.throws(() => resolve("issues", { repository: { ...repository, private: true } }));
    assert.throws(() => resolve("issues", { repository: { ...repository, full_name: "other/project" } }));
    assert.throws(() => resolve("issues", {}));
    assert.throws(() => resolve("pull_request_target", {}));
    assert.throws(() => resolve("check_run", {}));
    assert.throws(() => resolve("issue_comment", { issue: { number: "42" } }));
  });
});

it("recovers fork signals only through current local PRs at the exact head", () => {
  const sha = "a".repeat(40);
  const payload = { repository, workflow_run: { head_sha: sha, pull_requests: [] } };
  const entry = { ...pr, base: { repo: repository }, head: { sha } };
  const calls: number[] = [];
  const result = route("workflow_run", repository.full_name, payload, {
    ...targets, linkedIssues(number) { calls.push(number); return [42]; },
  }, (path, paginate) => {
    assert.equal(path, `repos/acme/project/commits/${sha}/pulls?per_page=100`);
    assert.equal(paginate, true);
    return [entry, { ...entry, head: { sha: "old" } }, { ...entry, base: { repo: { full_name: "a/b" } } }];
  });
  assert.deepEqual(calls, [87]);
  assert.deepEqual(result, [42]);
  assert.throws(() => resolve("workflow_run", { workflow_run: { pull_requests: [] } }));
});
