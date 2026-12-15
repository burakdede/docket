import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildBrief, parseCommand } from "../../src/core/invitation.js";
import { parsePolicy, refreshPolicy } from "../../src/core/policy.js";

function command(body: string) {
  return parseCommand("created", "User", body);
}

const issue = { title: "Count files", body: "## Steps\n\n1. Create a file.\n2. Verify." };
const policy = parsePolicy('version: 1\nscopes: {cli: {allow: ["src/**"]}}');

function brief(body: string, source = issue, config = policy) {
  const open = command(body);
  assert.ok(open?.kind === "open");
  return buildBrief(open, source, config);
}

describe("invitation commands", () => {
  it("only accepts the first line of a new human comment", () => {
    assert.equal(parseCommand("edited", "User", "/docket claim"), undefined);
    assert.equal(parseCommand("created", "Bot", "/docket claim"), undefined);
    for (const body of ["> /docket claim", "\n/docket claim", "~~~\n/docket claim", "    /docket claim",
      "/docket unknown", "/docket claim x", "/docket open self self", "/docket open scope=",
      "/docket assign lee", "/docket primary #0", "/docket primary #99999999999999999999"]) {
      assert.equal(command(body), undefined, body);
    }
    for (const kind of ["claim", "renew", "pause", "resume", "withdraw", "ready", "accept"]) {
      assert.deepEqual(command(`/docket ${kind}\r\n/docket claim`), { kind });
    }
    assert.deepEqual(command("/docket release"), { kind: "release", reason: null });
    assert.deepEqual(command("/docket release taking over"), { kind: "release", reason: "taking over" });
    assert.deepEqual(command("/docket primary #87"), { kind: "primary", number: 87 });
    assert.deepEqual(command("/docket assign @lee"), { kind: "assign", login: "lee" });
  });

  it("preserves issue forms and invalidates a revision on a source edit", () => {
    const original = brief("/docket open");
    assert.equal(original.mode, "select");
    assert.equal(original.goal, `${issue.title}\n\n${issue.body}`);
    assert.notEqual(brief("/docket open", { ...issue, title: "Different" }).digest, original.digest);
    assert.throws(() => brief("/docket open", { ...issue, body: "" }), /goal/);
    assert.throws(() => brief("/docket open scope=other"), /scope/);
    assert.throws(() => brief("/docket open\nGoal: one\nGoal: two"), /Duplicate/);
    assert.throws(() => brief("/docket open\nGoal: "), /nonempty/);
  });

  it("uses explicit fields and hashes only the selected scope", () => {
    const text = "/docket open scope=cli self\n\nGoal: Count files\nExclude: Push\nExclude: Stage\nEvidence: Counts\nReview: Index?";
    const original = brief(text);
    assert.equal(original.goal, "Count files");
    assert.equal(original.mode, "self");
    assert.deepEqual(original.exclude, ["Push", "Stage"]);
    assert.equal(original.review, "Index?");
    assert.equal(original.evidence, "Counts");
    assert.equal(brief(text, { ...issue, body: "edited" }).digest, original.digest);
    const docs = { allow: ["docs/**"], deny: [] };
    const extra = { ...policy, scopes: { ...policy.scopes, docs } };
    assert.equal(brief(text, issue, extra).digest, original.digest);
    assert.notEqual(brief(text, issue, { ...policy, scopes: { cli: docs } }).digest, original.digest);
  });
});

describe("repository policy", () => {
  it("requires no committed file and suspends decisions on invalid updates", () => {
    const defaults = parsePolicy();
    assert.deepEqual(defaults, {
      version: 1, self_claim_hours: 72, max_self_claims_per_user: 1,
      evidence_heading: "Evidence", scopes: {}, checks: [],
    });
    assert.deepEqual(refreshPolicy(undefined), { valid: true, policy: defaults });
    for (const line of ["version: 1", "unknown: true", "self_claim_hours: 23", "self_claim_hours: 337",
      "max_self_claims_per_user: 0", "max_self_claims_per_user: 6", "checks: [{app_id: 0, name: test}]",
      'scopes: {cli: {allow: ["["]}}', 'scopes: {cli: {allow: ["../src"]}}']) {
      const result = refreshPolicy(`version: 1\n${line}`, policy);
      assert.equal(result.valid, false, line);
      if (!result.valid) assert.equal(result.display, policy);
    }
  });
});

it("revisions each acceptance criterion and preserves their order", () => {
  const request = "/docket open self\nAccept: Wait five seconds\nAccept: Keep the retry limit";
  const original = brief(request);
  assert.notEqual(original.digest, brief(request.replace("five", "ten")).digest);
  assert.deepEqual(original.acceptance, ["Wait five seconds", "Keep the retry limit"]);
  assert.equal(Object.hasOwn(brief("/docket open"), "acceptance"), false);
});
