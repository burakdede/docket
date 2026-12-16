import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse } from "yaml";
import { it } from "node:test";
import assert from "node:assert/strict";

it("previews only two workflows and preserves existing conventions on repeat", () => {
  const cwd = mkdtempSync(join(tmpdir(), "docket-active-"));
  const run = (...args: string[]) => execFileSync("node", [join(process.cwd(), "dist/cli.js"), "init", ...args],
    { cwd, encoding: "utf8", stdio: "pipe" });
  try {
    assert.match(run("--dry-run"), /docket_signal.yml, docket.yml/);
    assert.ok(!existsSync(join(cwd, ".github")));
    const folder = join(cwd, ".github/workflows");
    mkdirSync(folder, { recursive: true });
    const ci = join(folder, "ci.yml");
    writeFileSync(ci, "name: ci\n");
    const legacy = join(folder, "custom.yml");
    writeFileSync(legacy, readFileSync("tests/fixtures/legacy/docket-lease.yml"));
    assert.match(run("--dry-run"), /custom.yml/);
    assert.throws(() => run(), { status: 2 });
    assert.ok(!existsSync(join(folder, "docket.yml")));
    rmSync(legacy);
    run();
    assert.equal(readFileSync(ci, "utf8"), "name: ci\n");
    assert.ok(!existsSync(join(cwd, ".specify")));
    for (const file of ["docket_signal.yml", "docket.yml"]) {
      assert.deepEqual(readFileSync(join(folder, file)), readFileSync(join(".github/workflows", file)));
    }
    const writer = readFileSync(join(folder, "docket.yml"), "utf8");
    const pins = [...writer.matchAll(/uses: burakdede\/docket@([0-9a-f]{40})$/gm)].map(match => match[1]);
    assert.equal(pins.length, 2);
    assert.equal(pins[0], pins[1]);
    assert.match(run(), /no new workflows/);
    writeFileSync(join(folder, "docket.yml"), "custom");
    assert.throws(() => run(), { status: 2 });
    assert.equal(readFileSync(join(folder, "docket.yml"), "utf8"), "custom");
    rmSync(folder, { recursive: true });
    symlinkSync(tmpdir(), folder);
    assert.throws(() => run(), { status: 2 });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

it("previews only compatible paths without importing local commands or lease settings", () => {
  const cwd = mkdtempSync(join(tmpdir(), "docket-import-"));
  try {
    mkdirSync(join(cwd, ".specify"));
    const path = join(cwd, ".specify/gates.yml");
    const config = readFileSync("templates/gates.yml", "utf8");
    writeFileSync(path, config);
    const out = execFileSync("node", [join(process.cwd(), "dist/cli.js"), "init", "--dry-run"], { cwd, encoding: "utf8" });
    assert.match(out, /imported:/);
    assert.match(out, /allow:/);
    assert.match(out, /deny:/);
    const additions = out.split("\n").filter((line) => line.startsWith("+ ")).map((line) => line.slice(2));
    const { allowed_paths, forbidden_paths } = parse(config).constraints;
    assert.deepEqual(parse(additions.join("\n")), {
      version: 1, scopes: { imported: { allow: allowed_paths, deny: forbidden_paths } },
    });
    assert.equal(readFileSync(path, "utf8"), config);
    assert.ok(!existsSync(join(cwd, ".github")));
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

it("previews CI gaps and subscribes only to selected PR workflows", () => {
  const cwd = mkdtempSync(join(tmpdir(), "docket-ci-"));
  const run = (...args: string[]) => execFileSync("node", [join(process.cwd(), "dist/cli.js"), "init", ...args],
    { cwd, encoding: "utf8", stdio: "pipe" });
  try {
    const folder = join(cwd, ".github/workflows");
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(cwd, ".github/docket.yml"), "version: 1\nchecks: [{app_id: 2, name: test}]");
    writeFileSync(join(folder, "ci.yml"), "name: CI\non: [push, pull_request]");
    writeFileSync(join(folder, "test.yaml"), 'name: "Integration: tests"\non:\n  pull_request:');
    writeFileSync(join(folder, "deploy.yml"), "name: Deploy\non: release");
    writeFileSync(join(folder, "docs.yml"), "name: Docs\non: pull_request");
    const writer = join(folder, "docket.yml");
    const preview = run("--dry-run");
    assert.match(preview, /CI.*Integration: tests/);
    assert.match(preview, /test.*--ci-workflow/);
    assert.doesNotMatch(preview, /Deploy/);
    for (const name of ["Docket", "Deploy", "missing", "CI\npermissions: write-all"]) {
      assert.throws(() => run("--ci-workflow", name), { status: 2 });
    }
    const args = ["--ci-workflow", "CI", "--ci-workflow", "Integration: tests"];
    assert.match(run("--dry-run", ...args), /workflow_run.*CI.*Integration: tests/);
    assert.ok(!existsSync(writer));
    run(...args);
    const content = readFileSync(writer, "utf8");
    assert.deepEqual(parse(content).on.workflow_run, {
      workflows: ["Docket PR signal", "CI", "Integration: tests"], types: ["completed"],
    });
    assert.match(run(...args), /no new workflows/);
    assert.match(run(), /no new workflows/);
    assert.throws(() => run("--ci-workflow", "Docs"), { status: 2 });
    assert.equal(readFileSync(writer, "utf8"), content);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
