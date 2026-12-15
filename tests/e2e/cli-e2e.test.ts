import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { GateReport } from "../../src/gate/runner.js";

describe("E2E build, packaging, and CLI smoke tests", () => {
  it("returns a single safe JSON decision on input and runtime failures", () => {
    const cli = join(process.cwd(), "dist/cli.js");
    const dir = mkdtempSync(join(tmpdir(), "docket-errors-"));
    try {
      const cases: [string[], number][] = [
        [["preview", "invalid"], 2],
        [["preview", "owner/project"], 5],
        [["inspect"], 2],
        [["verify", "--base", "private-value"], 5],
      ];
      for (const [args, code] of cases) {
        const result = spawnSync(process.execPath, [cli, ...args, "--json"], {
          cwd: dir, env: { PATH: dir }, encoding: "utf8",
        });
        assert.equal(result.status, code, args.join(" "));
        const decision = JSON.parse(result.stdout);
        assert.equal(decision.action, "STOP");
        assert.ok(decision.reason);
        assert.doesNotMatch(result.stdout + result.stderr, /private-value/);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("bundles dist/cli.js with shebang and clean npm pack contents", () => {
    const cliPath = join(process.cwd(), "dist/cli.js");
    assert.ok(existsSync(cliPath), "dist/cli.js must exist after npm run build");

    const head = readFileSync(cliPath, "utf8").slice(0, 64);
    assert.ok(head.startsWith("#!/usr/bin/env node"), "dist/cli.js must start with node shebang");

    const helpOut = execFileSync("node", [cliPath, "--help"], { encoding: "utf8" });
    assert.match(helpOut, /doctor/);
    assert.match(helpOut, /init/);
    assert.match(helpOut, /verify/);
    assert.match(helpOut, /grab/);
    assert.match(helpOut, /release/);
    assert.match(helpOut, /clean/);
    assert.match(helpOut, /completion/);

    const packJson = execFileSync("npm", ["pack", "--dry-run", "--json"], {
      encoding: "utf8",
    });
    const parsed = JSON.parse(packJson) as
      | Array<{ files: Array<{ path: string }> }>
      | { "@burakdede/docket"?: { files: Array<{ path: string }> } };
    const packEntry = Array.isArray(parsed) ? parsed[0] : parsed["@burakdede/docket"];
    const paths = (packEntry?.files ?? []).map((f) => f.path);

    assert.ok(paths.includes("dist/cli.js"));
    assert.ok(paths.includes("skills/docket/SKILL.md"));
    assert.ok(paths.includes("skills/docket/agents/openai.yaml"));
    assert.ok(paths.includes("skills/docket-maintainer/agents/openai.yaml"));
    assert.ok(paths.includes("skills/docket-maintainer/SKILL.md"));
    assert.ok(paths.includes("templates/gates.yml"));
    assert.ok(!paths.includes("templates/docket-lease.yml"));
    assert.ok(!paths.includes("templates/docket-verify.yml"));
    assert.ok(!paths.includes("templates/docket-label.yml"));
    assert.equal(
      paths.some((p) => p.startsWith("src/") || p.startsWith("tests/") || p.startsWith("backlog/")),
      false
    );
  });

  it("runs init --workflows and verify --trust-base-config --json end-to-end", () => {
    const cliPath = join(process.cwd(), "dist/cli.js");
    const repoDir = mkdtempSync(join(tmpdir(), "docket-e2e-"));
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
        JSON.stringify({ name: "fixture", scripts: { test: "node -e 'process.exit(0)'" } }),
        "utf8"
      );

      execFileSync("node", [cliPath, "init", "--workflows", "--local"], { cwd: repoDir, stdio: "pipe" });
      assert.ok(existsSync(join(repoDir, ".specify/gates.yml")));
      assert.ok(!existsSync(join(repoDir, ".specify/memory/constitution.md")));
      assert.ok(existsSync(join(repoDir, ".github/workflows/docket_signal.yml")));
      assert.match(readFileSync(join(repoDir, ".github/workflows/docket.yml"), "utf8"), /burakdede\/docket@[0-9a-f]{40}/);
      assert.ok(!existsSync(join(repoDir, ".github/workflows/docket-lease.yml")));
      assert.ok(!existsSync(join(repoDir, ".github/workflows/docket-verify.yml")));
      assert.ok(!existsSync(join(repoDir, ".github/workflows/docket-label.yml")));

      writeFileSync(join(repoDir, "src/lib.ts"), "export const v = 1;\n", "utf8");
      execFileSync("git", ["add", "."], { cwd: repoDir, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "base"], { cwd: repoDir, stdio: "pipe" });
      const baseSha = execFileSync("git", ["rev-parse", "HEAD"], {
        cwd: repoDir,
        encoding: "utf8",
      }).trim();

      writeFileSync(join(repoDir, "src/lib.ts"), "export const v = 2;\n", "utf8");
      writeFileSync(join(repoDir, "tests/lib.test.ts"), "export const ok = true;\n", "utf8");
      execFileSync("git", ["add", "."], { cwd: repoDir, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "feature"], { cwd: repoDir, stdio: "pipe" });

      const jsonOut = execFileSync(
        "node",
        [cliPath, "verify", "--trust-project", "--base", baseSha, "--trust-base-config", "--json"],
        { cwd: repoDir, encoding: "utf8" }
      );
      const report = JSON.parse(jsonOut) as GateReport;
      assert.equal(report.passed, true);
      assert.equal(report.files_changed, 2);
    } finally {
      rmSync(repoDir, { recursive: true, force: true });
    }
  });

  it("emits shell completion scripts via built CLI and validates all doc links", () => {
    const cliPath = join(process.cwd(), "dist/cli.js");
    for (const shell of ["bash", "zsh", "fish"]) {
      const out = execFileSync("node", [cliPath, "completion", shell], { encoding: "utf8" });
      assert.ok(out.length > 50, `completion output for ${shell} should be non-empty`);
    }

    const docFiles = [
      "README.md",
      "CONTRIBUTING.md",
      ...readdirSync("docs", { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
        .map((entry) => join(entry.parentPath, entry.name)),
    ];
    const linkRe = /\[[^\]]+\]\((\.[^)#]+)(?:#[^)]+)?\)/g;
    for (const file of docFiles) {
      const content = readFileSync(file, "utf8");
      for (const match of content.matchAll(linkRe)) {
        const rel = match[1];
        if (!rel) continue;
        const target = resolve(dirname(file), rel);
        assert.ok(existsSync(target), `Broken doc link in ${file}: ${rel}`);
      }
    }
  });
});
