import assert from "node:assert/strict";
import { it } from "node:test";
import { reviewContext } from "../../src/github/resume.js";

it("keeps decisions separate from replies and falls back when a comparison is missing", () => {
  const sha = "a".repeat(40);
  const pr = { number: 7, head: "c".repeat(40), branch: "fix" };
  const request = { user: { id: 2 }, state: "CHANGES_REQUESTED", body: "Count files", commit_id: sha };
  const reviews = [request, { ...request, state: "COMMENTED", body: "Thanks" }];
  const head = { sha: pr.head, ref: pr.branch, repo: { full_name: "sam/project" } };
  const display = () => reviewContext("acme/project", pr, "Testing", path => {
    if (path.includes("/reviews?")) return reviews;
    if (path.includes("/compare/")) {
      return null;
    }
    return { state: "open", user: { id: 1 }, base: { ref: "main" }, head, body: "## Testing\nSaw 2 files" };
  }, () => []);
  const initial = display();
  assert.match(initial, /pull\/7\/files/);
  assert.match(initial, /Count files/);
  assert.match(initial, /freshness unknown · Saw 2 files/);
  reviews.push({ ...request, state: "APPROVED", commit_id: "b".repeat(40) });
  assert.doesNotMatch(display(), /Count files/);
  reviews.push({ ...request, state: "DISMISSED", commit_id: pr.head });
  assert.match(display(), /No commits since the last review/);
  head.sha = "d".repeat(40);
  assert.throws(display, /PR moved/);
});
