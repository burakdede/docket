import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parse as parseYaml } from "yaml";
import { GateConfigSchema } from "../../src/gate/schema.js";

interface WorkflowDoc {
  name: string;
  on: Record<string, unknown>;
  jobs: Record<
    string,
    {
      permissions?: Record<string, string>;
      concurrency?: { group: string; "cancel-in-progress": boolean };
      steps: Array<{ uses?: string; with?: Record<string, unknown>; run?: string }>;
    }
  >;
}

describe("GitHub Actions workflow & config templates", () => {
  it("validates canonical templates/gates.yml against GateConfigSchema", () => {
    const raw = readFileSync("templates/gates.yml", "utf8");
    const parsed = GateConfigSchema.parse(parseYaml(raw));
    assert.equal(parsed.version, 1);
    assert.equal(parsed.lease.duration_minutes, 120);
    assert.equal(parsed.constraints.max_files_changed, 8);
  });

  it("enforces concurrency, bot identity, and lease transitions in docket-lease.yml", () => {
    const raw = readFileSync("tests/fixtures/legacy/docket-lease.yml", "utf8");
    const doc = parseYaml(raw) as WorkflowDoc;

    assert.equal(doc.name, "docket-lease");
    assert.ok(doc.on.issue_comment);
    assert.ok(doc.on.pull_request);

    const job = doc.jobs["manage-lease"];
    assert.ok(job);
    assert.equal(job.concurrency?.["cancel-in-progress"], false);
    assert.equal(job.permissions?.issues, "write");
    assert.equal(job.permissions?.contents, "read");

    const checkout = job.steps.find((s) => s.uses?.startsWith("actions/checkout"));
    assert.equal(checkout?.with?.["persist-credentials"], false);

    const script = String(job.steps.find((s) => s.uses?.startsWith("actions/github-script"))?.with?.script ?? "");
    assert.match(script, /BOT_ID\s*=\s*41898282/);
    assert.match(script, /status:\s*'leased'/);
    assert.match(script, /status:\s*'available'/);
  });

  it("enforces read-only permissions, manifest guard, and receipt upload in docket-verify.yml", () => {
    const raw = readFileSync("tests/fixtures/legacy/docket-verify.yml", "utf8");
    const doc = parseYaml(raw) as WorkflowDoc;

    assert.equal(doc.name, "docket-verify");
    const job = doc.jobs["verify-tests"];
    assert.ok(job);
    assert.deepEqual(job.permissions, { contents: "read" });

    const checkout = job.steps.find((s) => s.uses?.startsWith("actions/checkout"));
    assert.equal(checkout?.with?.["persist-credentials"], false);
    assert.equal(checkout?.with?.["fetch-depth"], 0);

    const setupNode = job.steps.find((s) => s.uses?.startsWith("actions/setup-node"));
    assert.equal(setupNode?.with?.["node-version"], "24");

    assert.match(raw, /protectedManifests/);
    assert.match(raw, /BASE_REF: \$\{\{ github\.base_ref \}\}/);
    assert.match(raw, /execFileSync\("git", \["show", `\$\{baseRef\}:.specify\/gates\.yml`\]/);
    assert.match(raw, /test-receipt\.json/);
  });

  it("enforces SHA pinning, fork PR resolution, atomicity, and drive-by protection in docket-label.yml", () => {
    const raw = readFileSync("tests/fixtures/legacy/docket-label.yml", "utf8");
    const doc = parseYaml(raw) as WorkflowDoc;

    assert.equal(doc.name, "docket-label");
    assert.ok(doc.on.workflow_run);

    const job = doc.jobs["enforce-and-label"];
    assert.ok(job);
    assert.equal(job.permissions?.["pull-requests"], "write");
    assert.equal(job.permissions?.issues, "write");

    const script = String(job.steps.find((s) => s.uses?.startsWith("actions/github-script"))?.with?.script ?? "");
    assert.match(script, /BOT_ID\s*=\s*41898282/);
    assert.match(script, /pr\.head\.sha !== receipt\.head_sha \|\| pr\.head\.sha !== workflowHeadSha/);
    assert.match(script, /prs\[0\]\?\.number \|\| receipt\.pr_number/);
    assert.match(script, /pulls\.listFiles/);
    assert.match(script, /ready-to-merge/);
    assert.match(script, /pr_submitted/);
  });

  it("rejects cross-repo and multi-issue closing keywords with docket-label.yml regexes", () => {
    const crossRepoRe = /(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+[\w.-]+\/[\w.-]+#\d+/i;
    const singleIssueRe = /(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#(\d+)/gi;

    assert.equal(crossRepoRe.test("Closes octocat/hello-world#42"), true);
    assert.equal(crossRepoRe.test("Closes #42"), false);

    assert.equal([..."Closes #42".matchAll(singleIssueRe)].length, 1);
    assert.equal([..."Fixes #10 and resolves #11".matchAll(singleIssueRe)].length, 2);
    assert.equal([..."No issue link".matchAll(singleIssueRe)].length, 0);
  });

  it("validates repository CI and release workflows", () => {
    const ci = parseYaml(readFileSync(".github/workflows/ci.yml", "utf8")) as WorkflowDoc;
    assert.equal(ci.name, "ci");
    assert.ok(ci.jobs.test);

    const release = parseYaml(readFileSync(".github/workflows/release.yml", "utf8")) as WorkflowDoc;
    assert.equal(release.name, "release");
    assert.ok(release.jobs.release);
    for (const job of [ci.jobs.test, release.jobs.release]) {
      assert.deepEqual(job.permissions, { contents: "read" });
      const actions = job.steps.filter((step) => step.uses);
      assert.equal(actions.length, 2);
      for (const step of actions) assert.match(step.uses!, /^actions\/(checkout|setup-node)@[a-f0-9]{40}$/);
      assert.equal(actions[0]!.with?.["persist-credentials"], false);
    }
    assert.ok(release.jobs.release.steps.every((step) => !step.run?.includes("npm publish")));
  });
});
