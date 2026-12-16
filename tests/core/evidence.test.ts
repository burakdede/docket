import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addEvidence, readEvidence } from "../../src/core/evidence.js";
import { inspectScope } from "../../src/core/scope.js";

describe("evidence", () => {
  it("preserves the selected template, legal checkboxes and line endings", () => {
    const before = "# Summary\r\n\r\n## Testing";
    const after = "\r\n<!-- Add results -->\r\n\r\n## Disclosure\r\n- [ ] Signed off\r\n";
    const result = addEvidence(before + after, "0 → 2 files", "Testing");
    assert.equal(result, before + "\r\n\r\n0 → 2 files\r\n" + after);
    assert.deepEqual(readEvidence(result, "testing").reports, ["0 → 2 files"]);
    assert.equal(addEvidence(result, "Overwrite", "Testing"), result);
  });

  it("ignores quoted examples, comments, incomplete tasks and placeholders", () => {
    const body = "~~~md\n## Evidence\nOK\n~~~\n\n> ## Evidence\n> OK";
    assert.deepEqual(readEvidence(body).reports, []);
    const empty = "## Evidence\n<!-- yes -->\n\nTBD\n\n- [ ] Ran tests\n\n> passed\n\n~~old~~";
    assert.deepEqual(readEvidence(empty).reports, []);
    assert.throws(() => addEvidence("## Evidence\n\n## Evidence", "new"), /Choose one/);
    assert.equal(addEvidence(body, ""), body);
    assert.equal(readEvidence(addEvidence(body, "Count now 2")).reports[0], "Count now 2");
  });

  it("rejects a list containing only placeholders", () => {
    assert.deepEqual(readEvidence("## Evidence\n- TODO\n- TBD").reports, []);
  });

  it("assesses generated and manual reports alike without counting command summaries", () => {
    for (const note of ["Local verification commands passed: 3", "No local verification commands ran."]) {
      for (const raw of ["TODO", "Tests pass.", "TBD", "Count 0 → 2.", "I could not reproduce the bug."]) {
        const manual = readEvidence("## Evidence\n" + raw);
        const generated = readEvidence("## Evidence\nAgent observation — " + raw + "\n\n" + note);
        assert.equal(generated.reports.length, manual.reports.length);
        assert.equal(generated.limitations.length, manual.limitations.length);
        assert.deepEqual(generated.executionNotes, [note]);

      }
      assert.deepEqual(readEvidence("## Evidence\nLimitation: TODO\n" + note).reports, []);
    }
  });

  it("keeps the actual observation beside a placeholder", () => {
    assert.deepEqual(readEvidence("## Evidence\n- TODO\n- count went from 0 to 2").reports,
      ["count went from 0 to 2"]);
  });

  it("requires detail while retaining specific results and limitations", () => {
    const body = "## Testing\nTests pass.\n\n- All tests passed!\n- TODO\n  - TBD\n" +
      "- [x] [Parser](https://example.org/run) returned 2 items\n- Limitation: Linux only";
    assert.deepEqual(readEvidence(body, "Testing"), {
      reports: ["Parser returned 2 items", "Limitation: Linux only"],
      limitations: ["Limitation: Linux only"],
      executionNotes: [],
    });
  });

  it("keeps claims and limitations distinct from observed checks", () => {
    const body = addEvidence("", "Agent reports all tests passed.\n\n### Limits\nCould not reproduce on Linux.");
    const result = readEvidence(body);
    assert.equal(result.reports.length, 2);
    assert.deepEqual(result.limitations, ["Could not reproduce on Linux."]);
    assert.equal("passed" in result, false);
  });
});

describe("scope", () => {
  const scope = { allow: ["src/**"], deny: ["src/generated/**"] };
  const moved = { status: "renamed", previous_filename: "src/generated/file", filename: "src/file" };
  const deleted = { status: "removed", filename: "docs/a" };
  it("evaluates both names and deletions with deny taking precedence", () => {
    const result = inspectScope([moved, deleted], 2, true, scope);
    assert.deepEqual(result.outside, ["src/generated/file", "docs/a"]);
    assert.equal(result.state, "outside");
    assert.equal(inspectScope([moved], 1, true).state, "unscoped");
    assert.equal(inspectScope([{ filename: "src/a", status: "added" }], 1, true, scope).state, "inside");
  });

  it("refuses a verdict for truncated, incomplete or duplicated pages", () => {
    assert.equal(inspectScope([moved], 1, false, scope).state, "attention");
    assert.equal(inspectScope([moved], 2, true, scope).state, "attention");
    assert.equal(inspectScope([moved, moved], 2, true, scope).state, "attention");
    assert.equal(inspectScope([{ filename: "src/a", status: "renamed" }], 1, true, scope).state, "attention");
    const files = Array.from({ length: 3001 }, (_, index) => ({ filename: `src/${index}`, status: "added" }));
    assert.equal(inspectScope(files, files.length, true, scope).state, "attention");
  });
});
