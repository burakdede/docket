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
