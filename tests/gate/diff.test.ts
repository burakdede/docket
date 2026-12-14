import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluateDiffPolicy, inspectGitDiff } from "../../src/gate/diff.js";
import { GateConfigSchema, type GateConfig } from "../../src/gate/schema.js";

function makeConfig(overrides: Partial<GateConfig["constraints"]> = {}, requireTests = true): GateConfig {
  return GateConfigSchema.parse({
    version: 1,
    verification: {
      commands: [],
      require_tests_modified: requireTests,
    },
    constraints: {
      allowed_paths: ["src/**", "tests/**", ".github/**"],
      forbidden_paths: [".github/**", ".specify/**", "package.json"],
      ...overrides,
    },
  });
}

function initTempRepo(): { repoDir: string; baseSha: string } {
  const repoDir = mkdtempSync(join(tmpdir(), "docket-diff-test-"));
  execFileSync("git", ["init"], { cwd: repoDir, stdio: "pipe" });
  execFileSync("git", ["config", "user.name", "Test"], { cwd: repoDir, stdio: "pipe" });
  execFileSync("git", ["config", "user.email", "test@example.com"], {
    cwd: repoDir,
    stdio: "pipe",
  });
  mkdirSync(join(repoDir, "src"), { recursive: true });
  mkdirSync(join(repoDir, "tests"), { recursive: true });
  writeFileSync(join(repoDir, "src/index.ts"), "export const x = 1;\n", "utf8");
  execFileSync("git", ["add", "."], { cwd: repoDir, stdio: "pipe" });
  execFileSync("git", ["commit", "-m", "init"], { cwd: repoDir, stdio: "pipe" });
  const baseSha = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: repoDir,
    encoding: "utf8",
  }).trim();
  return { repoDir, baseSha };
}

describe("inspectGitDiff & evaluateDiffPolicy", () => {
  it("preserves unusual names and counts added lines that resemble patch headers", () => {
    const { repoDir, baseSha } = initTempRepo();
    try {
      const path = "src/tab\tline\n雪 ";
      const content = "++ b/other";
      writeFileSync(join(repoDir, path), content + "\n");
      execFileSync("git", ["add", "."], { cwd: repoDir });
      execFileSync("git", ["commit", "-m", "Add unusual path"], { cwd: repoDir });

      const entries = inspectGitDiff(baseSha, repoDir);
      assert.equal(entries[0]?.path, path);
      assert.equal(entries[0]?.addedBytes, Buffer.byteLength(content));
    } finally {
      rmSync(repoDir, { recursive: true, force: true });
    }
  });

  it("keeps the previous mode when a symlink is deleted", () => {
    const { repoDir } = initTempRepo();
    try {
      symlinkSync("index.ts", join(repoDir, "src/link"));
      const git = (...args: string[]) => execFileSync("git", args, { cwd: repoDir });
      git("add", ".");
      git("commit", "-m", "Add link");
      git("rm", "src/link");
      git("commit", "-m", "Remove link");

      const entries = inspectGitDiff("HEAD^", repoDir);
      assert.equal(entries[0]?.isSymlink, true);
      assert.equal(entries[0]?.deleted, 1);
    } finally {
      rmSync(repoDir, { recursive: true, force: true });
    }
  });

  it("reports empty_diff when no changes exist", () => {
    const { repoDir, baseSha } = initTempRepo();
    try {
      const entries = inspectGitDiff(baseSha, repoDir);
      assert.equal(entries.length, 0);
      const violations = evaluateDiffPolicy(entries, makeConfig());
      assert.deepEqual(violations.map((v) => v.rule), ["empty_diff"]);
    } finally {
      rmSync(repoDir, { recursive: true, force: true });
    }
  });

  it("counts renames as two entries via --no-renames", () => {
    const { repoDir, baseSha } = initTempRepo();
    try {
      execFileSync("git", ["mv", "src/index.ts", "src/renamed.ts"], {
        cwd: repoDir,
        stdio: "pipe",
      });
      writeFileSync(join(repoDir, "tests/renamed.test.ts"), "export const ok = true;\n", "utf8");
      execFileSync("git", ["add", "."], { cwd: repoDir, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "rename"], { cwd: repoDir, stdio: "pipe" });

      const entries = inspectGitDiff(baseSha, repoDir);
      assert.equal(entries.length, 3);
      const violations = evaluateDiffPolicy(entries, makeConfig({ max_files_changed: 2 }));
      assert.ok(violations.some((v) => v.rule === "max_files_changed"));
    } finally {
      rmSync(repoDir, { recursive: true, force: true });
    }
  });

  it("blocks symlinks (mode 120000) and binary files", () => {
    const { repoDir, baseSha } = initTempRepo();
    try {
      symlinkSync("/etc/passwd", join(repoDir, "src/leak"));
      writeFileSync(join(repoDir, "src/blob.bin"), Buffer.from([0x00, 0x01, 0x02, 0xff]));
      writeFileSync(join(repoDir, "tests/a.test.ts"), "export const t = 1;\n", "utf8");
      execFileSync("git", ["add", "."], { cwd: repoDir, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "symlink and bin"], { cwd: repoDir, stdio: "pipe" });

      const entries = inspectGitDiff(baseSha, repoDir);
      const violations = evaluateDiffPolicy(entries, makeConfig());
      const rules = violations.map((v) => v.rule);
      assert.ok(rules.includes("allow_symlinks"));
      assert.ok(rules.includes("allow_binary_files"));
    } finally {
      rmSync(repoDir, { recursive: true, force: true });
    }
  });

  it("blocks submodules (mode 160000) in policy evaluation", () => {
    const violations = evaluateDiffPolicy(
      [
        {
          path: "src/sub",
          added: 1,
          deleted: 0,
          addedBytes: 20,
          isBinary: false,
          isSymlink: false,
          isSubmodule: true,
        },
        {
          path: "tests/sub.test.ts",
          added: 1,
          deleted: 0,
          addedBytes: 20,
          isBinary: false,
          isSymlink: false,
          isSubmodule: false,
        },
      ],
      makeConfig()
    );
    assert.ok(violations.some((v) => v.rule === "allow_submodules"));
  });

  it("blocks >32KB single-line minified dumps via max_bytes_added", () => {
    const { repoDir, baseSha } = initTempRepo();
    try {
      const payload = `export const big = "${"a".repeat(33_000)}";\n`;
      writeFileSync(join(repoDir, "src/index.ts"), payload, "utf8");
      writeFileSync(join(repoDir, "tests/index.test.ts"), "export const t = 1;\n", "utf8");
      execFileSync("git", ["add", "."], { cwd: repoDir, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "minified dump"], { cwd: repoDir, stdio: "pipe" });

      const entries = inspectGitDiff(baseSha, repoDir);
      const violations = evaluateDiffPolicy(entries, makeConfig());
      assert.ok(violations.some((v) => v.rule === "max_bytes_added"));
      assert.ok(!violations.some((v) => v.rule === "max_lines_added"));
    } finally {
      rmSync(repoDir, { recursive: true, force: true });
    }
  });

  it("evaluates forbidden_paths before allowed_paths and checks require_tests_modified", () => {
    const { repoDir, baseSha } = initTempRepo();
    try {
      mkdirSync(join(repoDir, ".github/workflows"), { recursive: true });
      writeFileSync(join(repoDir, ".github/workflows/evil.yml"), "name: evil\n", "utf8");
      writeFileSync(join(repoDir, "src/index.ts"), "export const x = 2;\n", "utf8");
      execFileSync("git", ["add", "."], { cwd: repoDir, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "touch workflow"], { cwd: repoDir, stdio: "pipe" });

      const entries = inspectGitDiff(baseSha, repoDir);
      const violations = evaluateDiffPolicy(entries, makeConfig());
      const rules = violations.map((v) => v.rule);
      assert.ok(rules.includes("forbidden_paths"));
      assert.ok(rules.includes("require_tests_modified"));
    } finally {
      rmSync(repoDir, { recursive: true, force: true });
    }
  });

  it("enforces max_lines_added and allowed_paths", () => {
    const violations = evaluateDiffPolicy(
      [
        {
          path: "docs/note.md",
          added: 12,
          deleted: 0,
          addedBytes: 120,
          isBinary: false,
          isSymlink: false,
          isSubmodule: false,
        },
        {
          path: "tests/note.test.ts",
          added: 2,
          deleted: 0,
          addedBytes: 20,
          isBinary: false,
          isSymlink: false,
          isSubmodule: false,
        },
      ],
      makeConfig({ max_lines_added: 10 })
    );
    const rules = violations.map((v) => v.rule);
    assert.ok(rules.includes("max_lines_added"));
    assert.ok(rules.includes("allowed_paths"));
  });
});
