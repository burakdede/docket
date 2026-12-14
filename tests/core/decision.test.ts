import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import { z } from "zod";
import { describeIssue, issueSchema, markdownBrief, nextAction } from "../../src/core/decision.js";
import { buildBrief } from "../../src/core/invitation.js";
import { nativeGrant, resolveOwnership } from "../../src/core/ownership.js";
import { parsePolicy } from "../../src/core/policy.js";

const example = issueSchema.parse(JSON.parse(readFileSync("contracts/issue.example.json", "utf8")));
const now = Date.parse(example.observed_at);

it("publishes the schema used by the evaluator", () => {
  const schema = JSON.parse(readFileSync("contracts/issue.schema.json", "utf8"));
  assert.deepEqual(schema, z.toJSONSchema(issueSchema));
  assert.equal(nextAction(example, 781, now), "START");
  assert.equal(nextAction(example, 782, now), "OTHER");
  assert.equal(nextAction(example, null, now), "STOP");
  assert.equal(nextAction(example, 781, now + 60001), "STOP");
  assert.equal(nextAction(example, 781, now - 1), "STOP");
  assert.equal(nextAction({ ...example, schema: "v2" }, 781, now), "STOP");
  assert.equal(nextAction({ ...example, expires_at: example.observed_at }, 781, now), "STOP");
  assert.equal(nextAction({ ...example, state: "bound" }, 781, now), "STOP");
  assert.equal(nextAction({ ...example, state: "attention" }, 781, now), "STOP");
  assert.equal(nextAction({ ...example, state: "available" }, 781, now), "ASK");
  assert.equal(nextAction({ ...example, state: "ask" }, 781, now), "ASK");
  assert.match(markdownBrief(example, "START"), /Exclude: Changing/);
});

it("gives human and agent readers the same owner, revision, work and next step", () => {
  const grant = nativeGrant({ id: 781, login: "lee" }, now - 1000);
  const brief = buildBrief({ kind: "open", mode: "self", scope: null, fields: [] },
    { title: "Test", body: "Include both files" }, parsePolicy());
  const pull = { id: 1, number: 87, authorId: 781, created: now, state: "open" as const,
    draft: true, supported: true, hosted: false };
  const pulls = [pull, { ...pull, id: 2, number: 88 }];
  const facts = {
    mode: brief.mode, now, current: true, retired: false, paused: false, changed: false,
    opened: now - 2000, assignees: [grant.holder], grant, binding: null, pulls,
  };
  const input = { repositoryId: 321, number: 42, revision: 3, brief, observedAt: now, pulls };
  const issue = describeIssue({ ...input, ownership: resolveOwnership(facts) });
  const action = nextAction(issue, 781, now);
  assert.equal(action, "RESUME");
  assert.equal(issue.primary_pr, 87);
  const text = markdownBrief(issue, action);
  for (const value of ["lee", "revision 3", "RESUME", "#87", "#88", "Include both files"]) {
    assert.ok(text.includes(value));
  }
  const available = describeIssue({ ...input, pulls: [],
    ownership: resolveOwnership({ ...facts, grant: null, assignees: [], pulls: [] }) });
  assert.match(markdownBrief(available, "ASK"), /claim/);
  const owned = describeIssue({ ...input, pulls: [],
    ownership: resolveOwnership({ ...facts, grant: { ...grant, kind: "self", expires: now + 500 }, pulls: [] }) });
  assert.ok(owned.expires_at);
});
