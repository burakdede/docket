import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assessChecks, reviewComparison, reviewQueue, type ReviewFacts } from "../../src/core/review.js";

const required = [{ name: "test", app_id: 1 }];
const green = {
  id: 3, appId: 1, name: "test", sha: "new", url: "https://github.com/acme/widget/actions/runs/3",
  status: "completed", conclusion: "success",
};
function evaluate(changes: Partial<ReviewFacts> = {}) {
  return reviewQueue({
    managed: true, attention: [], primary: true, draft: false, requestedChanges: false,
    authorInactiveMs: 0, outside: [], evidence: true, checks: [], waitingMs: 0, ...changes,
  });
}

describe("review queue", () => {
  it("only accepts a unique successful check with the expected name, app and current SHA", () => {
    const unrelated = [{ ...green, sha: "old" }, { ...green, appId: 2 }, { ...green, name: "other" }];
    const checks = assessChecks(required, "new", unrelated);
    assert.equal(evaluate({ checks }).queue, "checking");
    assert.equal(evaluate({ checks, waitingMs: 1800000 }).queue, "attention");
    assert.equal(evaluate({ checks: assessChecks(required, "new", [...unrelated, green]) }).queue, "review");
    assert.equal(evaluate({ checks: assessChecks(required, "new", [green, { ...green, id: 4 }]) }).queue, "attention");
    for (const conclusion of ["skipped", "cancelled", "failure", null]) {
      const result = assessChecks(required, "new", [{ ...green, conclusion }]);
      assert.equal(evaluate({ checks: result }).queue, "author");
    }
  });

  it("separates active runs from a blocked approval", () => {
    const waitingMs = 1800000;
    for (const status of ["in_progress", "queued", "waiting"]) {
      const checks = assessChecks(required, "new", [{ ...green, status, conclusion: null }]);
      assert.equal(evaluate({ checks, waitingMs: waitingMs - 1 }).queue, "checking");
      assert.equal(evaluate({ checks, waitingMs }).queue, status === "waiting" ? "attention" : "checking");
    }
  });

  it("retires missing links first and groups every author action", () => {
    const attention = ["Brief changed"];
    assert.equal(evaluate({ attention, managed: false }).queue, "retired");
    assert.equal(evaluate({ attention, draft: true }).queue, "attention");
    const result = evaluate({
      primary: false, draft: true, requestedChanges: true, outside: ["generated/a"], evidence: false,
      checks: [{ name: "lint", signal: "failed" }],
    });
    assert.equal(result.queue, "author");
    assert.equal(result.reasons.length, 6);
    assert.match(result.reasons.join(" "), /generated\/a/);
  });

  it("only flags inactivity while waiting on the author", () => {
    const authorInactiveMs = 14 * 86400000;
    assert.equal(evaluate({ authorInactiveMs }).queue, "review");
    assert.equal(evaluate({ authorInactiveMs, requestedChanges: true }).queue, "attention");
    assert.equal(evaluate({ authorInactiveMs: authorInactiveMs - 1, requestedChanges: true }).queue, "author");
    const full = reviewComparison("pr", "before", "after", null);
    assert.equal(full.url, "pr/files");
    assert.match(full.text, /unavailable/);
    assert.deepEqual(reviewComparison("pr", "before", "after", "compare"), {
      url: "compare", text: "Compare before to after",
    });
  });
});
