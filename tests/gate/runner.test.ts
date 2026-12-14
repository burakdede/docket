import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runAllGates, type GateReport } from "../../src/gate/runner.js";

function setupGateRepo(commands: string[]): { repoDir: string; baseSha: string } {
  const repoDir = mkdtempSync(join(tmpdir(), "docket-runner-test-"));
  execFileSync("git", ["init"], { cwd: repoDir, stdio: "pipe" });
  execFileSync("git", ["config", "user.name", "Test"], { cwd: repoDir, stdio: "pipe" });
  execFileSync("git", ["config", "user.email", "test@example.com"], {
    cwd: repoDir,
    stdio: "pipe",
  });

  mkdirSync(join(repoDir, ".specify"), { recursive: true });
  mkdirSync(join(repoDir, "src"), { recursive: true });
  mkdirSync(join(repoDir, "tests"), { recursive: true });

  const cmdYaml = commands.map((c) => `    - ${JSON.stringify(c)}`).join("\n");
  writeFileSync(
    join(repoDir, ".specify/gates.yml"),
    `version: 1
verification:
  commands:
${cmdYaml}
  require_tests_modified: true
constraints:
  max_files_changed: 4
  allowed_paths:
    - "src/**"
    - "tests/**"
`,
    "utf8"
  );
  writeFileSync(join(repoDir, "src/app.ts"), "export const v = 1;\n", "utf8");
  execFileSync("git", ["add", "."], { cwd: repoDir, stdio: "pipe" });
  execFileSync("git", ["commit", "-m", "base"], { cwd: repoDir, stdio: "pipe" });
  const baseSha = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: repoDir,
    encoding: "utf8",
  }).trim();
  return { repoDir, baseSha };
}

describe("runAllGates", () => {
  it("can inspect a project without gates and states what was not checked", () => {
    const { repoDir, baseSha } = setupGateRepo(["exit 1"]);
    try {
      rmSync(join(repoDir, ".specify/gates.yml"));
      const report = runAllGates({ baseRef: baseSha, trustBaseConfig: false, cwd: repoDir });
      assert.deepEqual(report.paths, [".specify/gates.yml"]);
      assert.ok(report.unchecked.includes("local tests not configured"));
      assert.equal(report.command_results.length, 0);
    } finally {
      rmSync(repoDir, { recursive: true, force: true });
    }
  });

  it("reports the exact checked tree without forwarding publishing credentials", () => {
    const { repoDir, baseSha } = setupGateRepo([
      'test -z "$GH_TOKEN$GITHUB_TOKEN$NPM_TOKEN" && cat tests/new.test.ts && git rev-parse HEAD^{tree}',
    ]);
    const env = { ...process.env, GH_TOKEN: "private", GITHUB_TOKEN: "private", NPM_TOKEN: "private" };
    try {
      writeFileSync(join(repoDir, "tests/new.test.ts"), "observation\n");
      const args = [join(process.cwd(), "dist/cli.js"), "verify", "--json", "--base", baseSha];
      const preview = spawnSync(process.execPath, args, { cwd: repoDir, encoding: "utf8", env });
      assert.equal(preview.status, 6);
      const skipped = JSON.parse(preview.stdout);
      assert.equal(skipped.skipped_commands.length, 1);
      const result = JSON.parse(execFileSync(process.execPath, [...args, "--trust-project"], {
        cwd: repoDir, encoding: "utf8", env,
      }));
      assert.equal(result.base_sha, baseSha);
      assert.equal(result.candidate_tree, skipped.candidate_tree);
      assert.equal(result.command_results[0].output, `observation\n${result.candidate_tree}`);
      assert.equal(result.policy_digest, skipped.policy_digest);
    } finally {
      rmSync(repoDir, { recursive: true, force: true });
    }
  });

  it("requires per-run trust and keeps command writes out of the source tree", () => {
    const { repoDir, baseSha } = setupGateRepo(["echo ran > marker"]);
    try {
      writeFileSync(join(repoDir, "tests/new.test.ts"), "observation\n");
      const options = { baseRef: baseSha, trustBaseConfig: true, cwd: repoDir };
      const preview = runAllGates(options);
      assert.equal(preview.command_results.length, 0);
      assert.equal(preview.passed, false);
      assert.equal(existsSync(join(repoDir, "marker")), false);

      const trusted = { ...options, trustProject: true };
      const result = runAllGates(trusted);
      assert.equal(result.passed, true);
      assert.equal(result.command_results.length, 1);
      assert.equal(existsSync(join(repoDir, "marker")), false);
      assert.equal(runAllGates(options).command_results.length, 0);
    } finally {
      rmSync(repoDir, { recursive: true, force: true });
    }
  });

  it("counts partial and untracked work without touching HEAD or the index", () => {
    const { repoDir, baseSha } = setupGateRepo(["node --version"]);
    const git = (...args: string[]) => execFileSync("git", args, { cwd: repoDir, encoding: "utf8" }).trim();
    try {
      writeFileSync(join(repoDir, "src/app.ts"), "staged\n");
      git("add", "src/app.ts");
      writeFileSync(join(repoDir, "src/app.ts"), "final\nsecond\n");
      writeFileSync(join(repoDir, "tests/new.test.ts"), "observation\n");
      mkdirSync(join(repoDir, ".docket"));
      writeFileSync(join(repoDir, ".docket/private"), "scratch");
      const index = join(repoDir, ".git/index");
      const before = readFileSync(index);

      const report = runAllGates({ baseRef: baseSha, trustBaseConfig: true, trustProject: true, cwd: repoDir });

      assert.equal(report.files_changed, 2);
      assert.equal(report.lines_added, 3);
      assert.deepEqual(readFileSync(index), before);
      assert.equal(git("rev-parse", "HEAD"), baseSha);
      assert.equal(git("show", ":src/app.ts"), "staged");
      assert.equal(readFileSync(join(repoDir, "src/app.ts"), "utf8"), "final\nsecond\n");
    } finally {
      rmSync(repoDir, { recursive: true, force: true });
    }
  });

  it("passes when diff policies and sequential verification commands succeed, and writes JSON report", () => {
    const { repoDir, baseSha } = setupGateRepo([
      'node -e "console.log(\\"step-1\\")"',
      'node -e "console.log(\\"step-2\\")"',
    ]);
    try {
      writeFileSync(join(repoDir, "src/app.ts"), "export const v = 2;\n", "utf8");
      writeFileSync(join(repoDir, "tests/app.test.ts"), "export const ok = true;\n", "utf8");
      execFileSync("git", ["add", "."], { cwd: repoDir, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "valid change"], { cwd: repoDir, stdio: "pipe" });

      const reportPath = join(repoDir, "gate-report.json");
      const report = runAllGates({
        baseRef: baseSha,
        trustBaseConfig: true,
        trustProject: true,
        cwd: repoDir,
        outputJsonPath: reportPath,
      });

      assert.equal(report.passed, true);
      assert.equal(report.files_changed, 2);
      assert.equal(report.command_results.length, 2);
      assert.equal(report.violations.length, 0);

      const saved = JSON.parse(readFileSync(reportPath, "utf8")) as GateReport;
      assert.equal(saved.passed, true);
      assert.equal(saved.head_sha, report.head_sha);
    } finally {
      rmSync(repoDir, { recursive: true, force: true });
    }
  });

  it("stops on the first failing verification command", () => {
    const { repoDir, baseSha } = setupGateRepo([
      'node -e "console.log(\\"ok\\")"',
      'node -e "console.error(\\"boom\\"); process.exit(2)"',
      'node -e "console.log(\\"should-not-run\\")"',
    ]);
    try {
      writeFileSync(join(repoDir, "src/app.ts"), "export const v = 2;\n", "utf8");
      writeFileSync(join(repoDir, "tests/app.test.ts"), "export const ok = true;\n", "utf8");
      execFileSync("git", ["add", "."], { cwd: repoDir, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "valid change"], { cwd: repoDir, stdio: "pipe" });

      const report = runAllGates({ baseRef: baseSha, trustBaseConfig: true, trustProject: true, cwd: repoDir });
      assert.equal(report.passed, false);
      assert.equal(report.command_results.length, 2);
      assert.equal(report.command_results[1]?.exit_code, 2);
      assert.equal(report.violations[0]?.rule, "verification_command_failed");
      assert.match(report.violations[0]?.message ?? "", /boom/);
    } finally {
      rmSync(repoDir, { recursive: true, force: true });
    }
  });

  it("skips verification commands when diff policy fails and enforces trustBaseConfig", () => {
    const { repoDir, baseSha } = setupGateRepo(['node -e "console.log(\\"ran\\")"']);
    try {
      // Attacker tries to weaken .specify/gates.yml in PR branch
      writeFileSync(
        join(repoDir, ".specify/gates.yml"),
        `version: 1
verification:
  commands: []
  require_tests_modified: false
constraints:
  allowed_paths:
    - "**"
`,
        "utf8"
      );
      writeFileSync(join(repoDir, "src/app.ts"), "export const v = 3;\n", "utf8");
      execFileSync("git", ["add", "."], { cwd: repoDir, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "tamper gates"], { cwd: repoDir, stdio: "pipe" });

      const report = runAllGates({ baseRef: baseSha, trustBaseConfig: true, trustProject: true, cwd: repoDir });
      assert.equal(report.passed, false);
      assert.equal(report.command_results.length, 0);
      assert.ok(report.violations.some((v) => v.rule === "forbidden_paths"));
      assert.ok(report.violations.some((v) => v.rule === "require_tests_modified"));
    } finally {
      rmSync(repoDir, { recursive: true, force: true });
    }
  });
});
