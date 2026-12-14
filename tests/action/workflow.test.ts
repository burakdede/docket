import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { it } from "node:test";
import { parse } from "yaml";

it("keeps all mutations in the resolved issue queue without a fork checkout", () => {
  const source = readFileSync("templates/docket.yml", "utf8");
  const workflow = parse(source);
  const { route, reconcile } = workflow.jobs;
  assert.equal(workflow.permissions.issues, "read");
  assert.equal(reconcile.permissions.issues, "write");
  assert.equal(reconcile.permissions.contents, "read");
  assert.equal(reconcile.permissions["pull-requests"], "read");
  assert.equal(reconcile.needs, "route");
  assert.equal(reconcile.strategy.matrix.issue, "${{ fromJSON(needs.route.outputs.issues) }}");
  assert.deepEqual(reconcile.concurrency, { group: "docket-issue-${{ matrix.issue }}", queue: "max" });
  assert.equal(workflow.concurrency.queue, "max");
  assert.match(workflow.concurrency.group, /docket claim/);
  assert.equal(route.steps.length, 1);
  assert.equal(reconcile.steps.length, 1);
  assert.equal(route.steps[0].uses, "burakdede/docket@DOCKET_SHA");
  assert.equal(reconcile.steps[0].uses, route.steps[0].uses);
  assert.equal(reconcile.steps[0].with.issue, "${{ matrix.issue }}");
  assert.doesNotMatch(source, /actions\/checkout|run: |head\.ref|secrets\./);
});
