import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nativeGrant, resolveOwnership, type OwnershipFacts, type Pull } from "../../src/core/ownership.js";

const lee = { id: 1, login: "lee" };
const jo = { id: 2, login: "jo" };
const grant = { ...nativeGrant(lee, 10), kind: "self" as const, expires: 100 };
const pr: Pull = {
  id: 201, number: 87, authorId: lee.id, created: 12, state: "open", draft: true, supported: true, hosted: false,
};
const binding = { id: pr.id, authorId: lee.id, sponsorId: lee.id };

function decide(changes: Partial<OwnershipFacts> = {}) {
  return resolveOwnership({
    mode: "select", opened: 5, now: 50, current: true, retired: false, paused: false, changed: false,
    assignees: [], grant: null, binding: null, pulls: [], ...changes,
  });
}

describe("ownership", () => {
  it("distinguishes an invitation, native assignment and a suspended start", () => {
    assert.equal(decide().state, "ask");
    assert.equal(decide({ mode: "self" }).state, "available");
    assert.equal(decide({ paused: true }).state, "paused");
    assert.equal(decide({ retired: true }).state, "retired");
    assert.equal(decide({ assignees: [lee, jo] }).state, "attention");
    assert.equal(decide({ assignees: [jo], grant }).state, "attention");
    const owned = decide({ assignees: [lee], paused: true });
    assert.equal(owned.state, "owned");
    assert.equal(owned.grant?.expires, null);
    assert.equal(decide({ grant: owned.grant }).state, "ask");
    assert.equal(decide({ grant, changed: true }).state, "changed");
    assert.equal(decide({ grant, changed: true }).grant, grant);
  });

  it("checks GitHub before expiry and stops the clock on a matching draft", () => {
    assert.equal(decide({ grant, now: 100, current: false }).state, "attention");
    assert.equal(decide({ grant, now: 100 }).grant, null);
    assert.equal(decide({ grant, now: 100, pulls: [{ ...pr, created: 100 }] }).state, "attention");
    const second = { ...pr, id: 202, number: 88 };
    const result = decide({ grant, now: 101, pulls: [second, pr] });
    assert.equal(result.state, "bound");
    assert.deepEqual(result.binding, binding);
    assert.equal(result.grant?.expires, null);
    assert.deepEqual(decide({ grant, binding, pulls: [pr, { ...second, state: "closed" }] }).binding, binding);
  });

  it("requires explicit adoption of older work and confirmation of hosted delegation", () => {
    const old = { ...pr, created: 1 };
    const bot = { ...pr, authorId: 99, hosted: true };
    assert.equal(decide({ grant, pulls: [old] }).state, "attention");
    assert.equal(decide({ grant, pulls: [old], confirmedPrimary: 87 }).state, "bound");
    assert.equal(decide({ grant, pulls: [bot] }).state, "attention");
    assert.equal(decide({ pulls: [bot], confirmedPrimary: 87 }).state, "attention");
    const result = decide({ grant, pulls: [bot], confirmedPrimary: 87 });
    assert.deepEqual(result.binding, { id: pr.id, authorId: 99, sponsorId: 1 });
    assert.equal(decide({ grant, pulls: [{ ...pr, authorId: 2 }], confirmedPrimary: 87 }).state, "attention");
    assert.equal(decide({ grant, pulls: [{ ...pr, supported: false }] }).state, "attention");
  });

  it("keeps a binding through secondary closure and protects unresolved work on primary closure", () => {
    const closed = { ...pr, state: "closed" as const };
    assert.equal(decide({ grant, binding, pulls: [closed] }).state, "ask");
    assert.equal(decide({ grant, binding, pulls: [closed], assignees: [lee] }).state, "attention");
    assert.equal(decide({ grant, binding, pulls: [closed, { ...pr, id: 20 }] }).state, "attention");
    assert.equal(decide({ grant, binding, pulls: [] }).state, "attention");
    assert.equal(decide({ grant, binding, pulls: [{ ...pr, state: "merged" }] }).state, "retired");
    assert.equal(decide({ grant, binding, pulls: [{ ...pr, authorId: 9 }] }).state, "attention");
  });
});
