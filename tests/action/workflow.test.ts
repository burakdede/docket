import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { it } from "node:test";
import { parse } from "yaml";

it("keeps all mutations in the resolved issue queue without a fork checkout", () => {
  const source = readFileSync("templates/docket.yml", "utf8");
  const workflow = parse(source);
  const { route, reconcile } = workflow.jobs;
  for (const path of ["templates/docket.yml", ".github/workflows/docket.yml"]) {
    const writer = parse(readFileSync(path, "utf8"));
    for (const event of ["labeled", "unlabeled"]) assert.ok(writer.on.issues.types.includes(event));
    assert.match(writer.jobs.route.if, /github.event.label.name/);
    assert.deepEqual(writer.on.push.paths, [".github/docket.yml"]);
    assert.equal(writer.jobs.route.steps[0].uses, writer.jobs.reconcile.steps[0].uses);
  }
  assert.equal(workflow.permissions.issues, "read");
  assert.equal(reconcile.permissions.issues, "write");
  assert.equal(reconcile.permissions.contents, "read");
  assert.equal(workflow.permissions["pull-requests"], "read");
  assert.equal(reconcile.permissions["pull-requests"], "write");
  assert.equal(reconcile.needs, "route");
  assert.equal(reconcile.strategy.matrix.issue, "${{ fromJSON(needs.route.outputs.issues) }}");
  assert.deepEqual(reconcile.concurrency, { group: "docket-issue-${{ matrix.issue }}", queue: "max" });
  assert.equal(workflow.concurrency.queue, "max");
  assert.match(workflow.concurrency.group, /docket/);
  assert.equal(route.steps.length, 1);
  assert.equal(reconcile.steps.length, 1);
  assert.equal(route.steps[0].uses, "burakdede/docket@DOCKET_SHA");
  assert.equal(reconcile.steps[0].uses, route.steps[0].uses);
  assert.equal(reconcile.steps[0].with.issue, "${{ matrix.issue }}");
  assert.doesNotMatch(source, /actions\/checkout|run: |head\.ref|secrets\./);
});

it("isolates untrusted pull request signals from the default branch writer", () => {
  const signal = parse(readFileSync("templates/docket_signal.yml", "utf8"));
  const writer = parse(readFileSync("templates/docket.yml", "utf8"));
  assert.deepEqual(signal.permissions, {});
  assert.ok(signal.on.pull_request.types.includes("review_requested"));
  assert.ok(signal.on.pull_request.types.includes("review_request_removed"));
  assert.deepEqual(signal.jobs.signal.steps, [{ run: 'echo "Refresh linked Docket issues"' }]);
  assert.deepEqual(writer.on.workflow_run, { workflows: [signal.name], types: ["completed"] });
  assert.equal(writer.on.pull_request_target, undefined);
});
