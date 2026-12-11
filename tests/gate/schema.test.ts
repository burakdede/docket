import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parse as parseYaml } from "yaml";
import { ZodError } from "zod";
import { GateConfigSchema, loadGateConfig } from "../../src/gate/schema.js";

describe("GateConfigSchema", () => {
  it("hydrates defaults for a minimal valid configuration", () => {
    const minimal = {
      version: 1,
      verification: {},
      constraints: {
        allowed_paths: ["src/**"],
      },
    };

    const parsed = GateConfigSchema.parse(minimal);
    assert.equal(parsed.version, 1);
    assert.equal(parsed.lease.duration_minutes, 120);
    assert.equal(parsed.lease.enforce_on_labeled_issues, true);
    assert.equal(parsed.lease.auto_close_unleased_prs, false);
    assert.equal(parsed.disclosure.append_trailer, true);
    assert.equal(parsed.setup.install_command, "npm ci --ignore-scripts");
    assert.deepEqual(parsed.verification.commands, []);
    assert.equal(parsed.verification.require_tests_modified, true);
    assert.deepEqual(parsed.verification.test_patterns, [
      "**/*.test.*",
      "**/*.spec.*",
      "tests/**",
      "__tests__/**",
    ]);
    assert.equal(parsed.constraints.max_files_changed, 8);
    assert.equal(parsed.constraints.max_lines_added, 300);
    assert.equal(parsed.constraints.max_bytes_added, 32768);
    assert.equal(parsed.constraints.allow_binary_files, false);
    assert.equal(parsed.constraints.allow_symlinks, false);
    assert.equal(parsed.constraints.allow_submodules, false);
    assert.deepEqual(parsed.constraints.forbidden_paths, [".github/**", ".specify/**"]);
  });

  it("rejects out-of-range numeric bounds and invalid versions", () => {
    assert.throws(
      () =>
        GateConfigSchema.parse({
          version: 2,
          verification: {},
          constraints: { allowed_paths: ["src/**"] },
        }),
      ZodError
    );

    assert.throws(
      () =>
        GateConfigSchema.parse({
          version: 1,
          lease: { duration_minutes: 10 },
          verification: {},
          constraints: { allowed_paths: ["src/**"] },
        }),
      ZodError
    );

    assert.throws(
      () =>
        GateConfigSchema.parse({
          version: 1,
          lease: { duration_minutes: 500 },
          verification: {},
          constraints: { allowed_paths: ["src/**"] },
        }),
      ZodError
    );

    assert.throws(
      () =>
        GateConfigSchema.parse({
          version: 1,
          verification: {},
          constraints: { max_files_changed: 101, allowed_paths: ["src/**"] },
        }),
      ZodError
    );

    assert.throws(
      () =>
        GateConfigSchema.parse({
          version: 1,
          verification: {},
          constraints: { max_bytes_added: 128, allowed_paths: ["src/**"] },
        }),
      ZodError
    );

    assert.throws(
      () =>
        GateConfigSchema.parse({
          version: 1,
          verification: {},
          constraints: { allowed_paths: [] },
        }),
      ZodError
    );
  });

  it("reports line/column context on invalid YAML syntax", () => {
    assert.throws(
      () => parseYaml("version: 1\nconstraints:\n  allowed_paths: [unclosed\n"),
      /YAMLParseError|flow/i
    );
  });
});

describe("loadGateConfig", () => {
  it("loads from disk and from a trusted git ref", () => {
    const repoDir = mkdtempSync(join(tmpdir(), "docket-schema-test-"));
    try {
      execFileSync("git", ["init"], { cwd: repoDir, stdio: "pipe" });
      execFileSync("git", ["config", "user.name", "Test"], { cwd: repoDir, stdio: "pipe" });
      execFileSync("git", ["config", "user.email", "test@example.com"], {
        cwd: repoDir,
        stdio: "pipe",
      });

      mkdirSync(join(repoDir, ".specify"), { recursive: true });
      writeFileSync(
        join(repoDir, ".specify/gates.yml"),
        `version: 1
verification:
  commands:
    - "npm test"
constraints:
  max_files_changed: 5
  allowed_paths:
    - "src/**"
`,
        "utf8"
      );

      execFileSync("git", ["add", "."], { cwd: repoDir, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "base"], { cwd: repoDir, stdio: "pipe" });
      const baseSha = execFileSync("git", ["rev-parse", "HEAD"], {
        cwd: repoDir,
        encoding: "utf8",
      }).trim();

      // Mutate working tree gates.yml (simulating an untrusted PR attempt)
      writeFileSync(
        join(repoDir, ".specify/gates.yml"),
        `version: 1
verification:
  commands: []
constraints:
  max_files_changed: 99
  allowed_paths:
    - "**"
`,
        "utf8"
      );

      const diskConfig = loadGateConfig({ cwd: repoDir });
      assert.equal(diskConfig.constraints.max_files_changed, 99);

      const trustedConfig = loadGateConfig({ fromGitRef: baseSha, cwd: repoDir });
      assert.equal(trustedConfig.constraints.max_files_changed, 5);
      assert.deepEqual(trustedConfig.verification.commands, ["npm test"]);
    } finally {
      rmSync(repoDir, { recursive: true, force: true });
    }
  });
});
