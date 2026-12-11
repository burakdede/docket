import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parse as parseYaml } from "yaml";
import { createProgram, initRepository } from "../../src/cli.js";
import { GateConfigSchema } from "../../src/gate/schema.js";
import { generateCompletionScript } from "../../src/ui/completion.js";

describe("CLI core commands", () => {
  it("initRepository scaffolds valid gates.yml across ecosystems without clobbering constitution", () => {
    const dir = mkdtempSync(join(tmpdir(), "docket-init-test-"));
    try {
      // Python repo fixture
      const pyDir = join(dir, "py");
      mkdirSync(pyDir, { recursive: true });
      writeFileSync(join(pyDir, "pyproject.toml"), "[project]\nname='demo'\n", "utf8");
      const pyRes = initRepository({ cwd: pyDir });
      assert.equal(pyRes.installCmd, "pip install -e .[dev]");
      assert.deepEqual(pyRes.verifyCmds, ["pytest"]);
      GateConfigSchema.parse(parseYaml(readFileSync(join(pyDir, ".specify/gates.yml"), "utf8")));

      // Go repo fixture with existing constitution & --workflows
      const goDir = join(dir, "go");
      mkdirSync(join(goDir, ".specify/memory"), { recursive: true });
      writeFileSync(join(goDir, "go.mod"), "module example.com/demo\n", "utf8");
      writeFileSync(join(goDir, ".specify/memory/constitution.md"), "Custom rules.\n", "utf8");
      const goRes = initRepository({ cwd: goDir, workflows: true });
      assert.equal(goRes.installCmd, "go mod download");
      assert.deepEqual(goRes.verifyCmds, ["go test ./..."]);
      assert.equal(goRes.copiedWorkflows.length, 3);
      assert.equal(
        readFileSync(join(goDir, ".specify/memory/constitution.md"), "utf8"),
        "Custom rules.\n"
      );
      assert.ok(existsSync(join(goDir, ".github/workflows/docket-verify.yml")));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("generates shell completions for bash, zsh, and fish", () => {
    assert.match(generateCompletionScript("bash"), /complete -F _docket_completions docket/);
    assert.match(generateCompletionScript("zsh"), /#compdef docket/);
    assert.match(generateCompletionScript("fish"), /complete -c docket/);
  });

  it("executes verify and clean via built CLI", () => {
    execFileSync("npm", ["run", "build"], { stdio: "pipe" });
    const dir = mkdtempSync(join(tmpdir(), "docket-cli-verify-"));
    const docketHome = join(dir, "docket-home");
    const repoDir = join(dir, "repo");
    mkdirSync(repoDir, { recursive: true });

    try {
      execFileSync("git", ["init", "-b", "main"], { cwd: repoDir, stdio: "pipe" });
      execFileSync("git", ["config", "user.name", "Test"], { cwd: repoDir, stdio: "pipe" });
      execFileSync("git", ["config", "user.email", "test@example.com"], {
        cwd: repoDir,
        stdio: "pipe",
      });
      mkdirSync(join(repoDir, "src"), { recursive: true });
      mkdirSync(join(repoDir, "tests"), { recursive: true });
      writeFileSync(
        join(repoDir, "package.json"),
        JSON.stringify({ name: "demo", scripts: { test: "node -e 'process.exit(0)'" } }),
        "utf8"
      );
      initRepository({ cwd: repoDir });
      writeFileSync(join(repoDir, "src/a.ts"), "export const a = 1;\n", "utf8");
      execFileSync("git", ["add", "."], { cwd: repoDir, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "base"], { cwd: repoDir, stdio: "pipe" });
      const baseSha = execFileSync("git", ["rev-parse", "HEAD"], {
        cwd: repoDir,
        encoding: "utf8",
      }).trim();

      writeFileSync(join(repoDir, "src/a.ts"), "export const a = 2;\n", "utf8");
      writeFileSync(join(repoDir, "tests/a.test.ts"), "export const ok = true;\n", "utf8");
      execFileSync("git", ["add", "."], { cwd: repoDir, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "change"], { cwd: repoDir, stdio: "pipe" });

      const cliPath = join(process.cwd(), "dist/cli.js");
      const out = execFileSync("node", [cliPath, "verify", "--base", baseSha], {
        cwd: repoDir,
        encoding: "utf8",
      });
      assert.match(out, /docket gate verification PASSED/);

      // Test clean
      mkdirSync(join(docketHome, "workspaces/demo-issue-1"), { recursive: true });
      const cleanOut = execFileSync("node", [cliPath, "clean"], {
        env: { ...process.env, DOCKET_HOME: docketHome },
        encoding: "utf8",
      });
      assert.match(cleanOut, /Removed 1 workspace\(s\)\./);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("exposes expected commands on commander program", () => {
    const names = createProgram().commands.map((c) => c.name());
    assert.deepEqual(names, ["doctor", "init", "verify", "clean", "completion", "grab", "release"]);
  });
});
