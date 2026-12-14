import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  commitPushAndCreatePr,
  formatCommitMessage,
  formatPrBody,
  getDiffSummaryForReview,
} from "../fixtures/legacy/publish.js";
import {
  cleanAllWorktrees,
  getWorktreePath,
  prepareIssueWorktree,
} from "../../src/git/worktree.js";

describe("worktree & disclosure helpers", () => {
  it("formats commit messages and PR bodies with or without Assisted-by trailer", () => {
    const withTrailer = formatCommitMessage({
      issueNumber: 42,
      issueTitle: "Handle edge case",
      agentName: "claude",
      appendTrailer: true,
    });
    assert.match(withTrailer, /^fix: resolve #42 \(Handle edge case\)/);
    assert.match(withTrailer, /Assisted-by: claude via docket/);

    const withoutTrailer = formatCommitMessage({
      issueNumber: 42,
      issueTitle: "Handle edge case",
      agentName: "claude",
      appendTrailer: false,
    });
    assert.doesNotMatch(withoutTrailer, /Assisted-by/);

    const prBody = formatPrBody({
      issueNumber: 42,
      agentName: "codex",
      appendTrailer: true,
      report: {
        passed: true,
        head_sha: "abc123",
        base_ref: "upstream/main",
        files_changed: 2,
        lines_added: 15,
        bytes_added: 420,
        violations: [],
        command_results: [{ command: "npm test", exit_code: 0, output: "ok" }],
      },
    });
    assert.match(prBody, /^Closes #42/);
    assert.match(prBody, /`npm test` \(exit 0\)/);
    assert.match(prBody, /Assisted-by: codex via docket/);
  });

  it("creates bare mirror + worktree, hides .docket/ from git status, resumes safely, and cleans up", async () => {
    const root = mkdtempSync(join(tmpdir(), "docket-wt-test-"));
    const originRepo = join(root, "origin-repo");
    const docketHome = join(root, "docket-home");
    const prevHome = process.env.DOCKET_HOME;
    process.env.DOCKET_HOME = docketHome;

    try {
      mkdirSync(originRepo, { recursive: true });
      execFileSync("git", ["init", "-b", "main"], { cwd: originRepo, stdio: "pipe" });
      execFileSync("git", ["config", "user.name", "Test"], { cwd: originRepo, stdio: "pipe" });
      execFileSync("git", ["config", "user.email", "test@example.com"], {
        cwd: originRepo,
        stdio: "pipe",
      });
      writeFileSync(join(originRepo, "README.md"), "# Test\n", "utf8");
      execFileSync("git", ["add", "."], { cwd: originRepo, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "initial"], { cwd: originRepo, stdio: "pipe" });

      const prep1 = prepareIssueWorktree({
        owner: "acme",
        repo: "widget",
        defaultBranch: "main",
        issueNumber: 15,
        contributorLogin: "alice",
        upstreamUrl: originRepo,
        skipForkEnsure: true,
      });

      assert.equal(prep1.worktreePath, getWorktreePath("acme", "widget", 15));
      assert.equal(prep1.branchName, "docket/issue-15");

      // Write .docket/TASK.md and confirm git status stays clean
      mkdirSync(join(prep1.worktreePath, ".docket"), { recursive: true });
      writeFileSync(join(prep1.worktreePath, ".docket/TASK.md"), "# Untrusted\n", "utf8");
      const statusOut = execFileSync("git", ["-C", prep1.worktreePath, "status", "--short"], {
        encoding: "utf8",
      }).trim();
      assert.equal(statusOut, "");

      writeFileSync(join(prep1.worktreePath, "dirty.txt"), "dirty\n", "utf8");
      const prep2 = prepareIssueWorktree({
        owner: "acme",
        repo: "widget",
        defaultBranch: "main",
        issueNumber: 15,
        contributorLogin: "alice",
        upstreamUrl: originRepo,
        skipForkEnsure: true,
      });
      const statusAfterResume = execFileSync("git", ["-C", prep2.worktreePath, "status", "--short"], {
        encoding: "utf8",
      }).trim();
      assert.equal(statusAfterResume, "?? dirty.txt");

      const path = prep2.worktreePath;
      const approve = async () => true;
      assert.equal(await cleanAllWorktrees(approve), 0);
      rmSync(join(path, "dirty.txt"));
      assert.equal(await cleanAllWorktrees(approve), 0);
      rmSync(join(path, ".docket"), { recursive: true });
      const preview = spawnSync(process.execPath, ["dist/cli.js", "clean"], { encoding: "utf8" });
      assert.equal(preview.status, 6);
      assert.equal(preview.stdout.split("\n")[0], path);
      assert.ok(existsSync(path));
      assert.equal(await cleanAllWorktrees(async (paths) => {
        assert.deepEqual(paths, [path]);
        return false;
      }), 0);
      assert.equal(await cleanAllWorktrees(async () => {
        writeFileSync(join(path, "late.txt"), "keep");
        return true;
      }), 0);
      const git = (...args: string[]) => execFileSync("git", ["-C", path, ...args], { stdio: "pipe" });
      git("add", "late.txt");
      git("-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-m", "Keep work");
      assert.equal(await cleanAllWorktrees(approve), 0);
      assert.ok(existsSync(join(path, "late.txt")));
      git("update-ref", "refs/remotes/fork/docket/issue-15", "HEAD");
      assert.equal(await cleanAllWorktrees(approve), 1);
      assert.equal(existsSync(path), false);
      assert.equal(await cleanAllWorktrees(approve), 0);
      prepareIssueWorktree({
        owner: "acme",
        repo: "widget",
        defaultBranch: "main",
        issueNumber: 15,
        contributorLogin: "alice",
        upstreamUrl: originRepo,
        skipForkEnsure: true,
      });
      assert.ok(existsSync(join(path, "late.txt")));
    } finally {
      if (prevHome === undefined) {
        delete process.env.DOCKET_HOME;
      } else {
        process.env.DOCKET_HOME = prevHome;
      }
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("reviews diff summary and executes commitPushAndCreatePr with --force-with-lease and gh shim", async () => {
    const root = mkdtempSync(join(tmpdir(), "docket-pr-test-"));
    const originRepo = join(root, "origin-repo");
    const forkBare = join(root, "fork-bare.git");
    const binDir = join(root, "bin");
    const docketHome = join(root, "docket-home");
    const prevHome = process.env.DOCKET_HOME;
    const prevPath = process.env.PATH ?? "";
    process.env.DOCKET_HOME = docketHome;
    process.env.PATH = `${binDir}:${prevPath}`;

    try {
      mkdirSync(originRepo, { recursive: true });
      mkdirSync(binDir, { recursive: true });
      execFileSync("git", ["init", "-b", "main"], { cwd: originRepo, stdio: "pipe" });
      execFileSync("git", ["config", "user.name", "Test"], { cwd: originRepo, stdio: "pipe" });
      execFileSync("git", ["config", "user.email", "test@example.com"], {
        cwd: originRepo,
        stdio: "pipe",
      });
      writeFileSync(join(originRepo, "README.md"), "# Test\n", "utf8");
      execFileSync("git", ["add", "."], { cwd: originRepo, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "initial"], { cwd: originRepo, stdio: "pipe" });

      execFileSync("git", ["clone", "--bare", originRepo, forkBare], { stdio: "pipe" });

      // Shim `gh` to handle `pr create`
      const ghShim = join(binDir, "gh");
      writeFileSync(
        ghShim,
        `#!/bin/sh\necho "https://github.com/acme/widget/pull/101"\n`,
        "utf8"
      );
      chmodSync(ghShim, 0o755);

      const { worktreePath, branchName } = prepareIssueWorktree({
        owner: "acme",
        repo: "widget",
        defaultBranch: "main",
        issueNumber: 21,
        contributorLogin: "alice",
        upstreamUrl: originRepo,
        skipForkEnsure: true,
      });

      execFileSync("git", ["-C", worktreePath, "remote", "set-url", "fork", forkBare], {
        stdio: "pipe",
      });
      execFileSync("git", ["-C", worktreePath, "config", "user.name", "Alice"], { stdio: "pipe" });
      execFileSync("git", ["-C", worktreePath, "config", "user.email", "alice@example.com"], {
        stdio: "pipe",
      });

      mkdirSync(join(worktreePath, ".docket"), { recursive: true });
      writeFileSync(join(worktreePath, ".docket/TASK.md"), "secret prompt\n", "utf8");
      writeFileSync(join(worktreePath, "fix.ts"), "export const fixed = true;\n", "utf8");
      execFileSync("git", ["-C", worktreePath, "add", "fix.ts"], { stdio: "pipe" });
      execFileSync("git", ["-C", worktreePath, "commit", "-m", "wip"], { stdio: "pipe" });

      const stat = getDiffSummaryForReview(worktreePath, "upstream/main");
      assert.match(stat, /fix\.ts/);

      // Add an uncommitted change for commitPushAndCreatePr to commit & push
      writeFileSync(join(worktreePath, "fix.ts"), "export const fixed = 2;\n", "utf8");

      const prUrl = commitPushAndCreatePr({
        worktreePath,
        owner: "acme",
        repo: "widget",
        defaultBranch: "main",
        contributorLogin: "alice",
        branchName,
        issueNumber: 21,
        issueTitle: "Fix bug",
        agentName: "claude",
        appendTrailer: true,
        report: {
          passed: true,
          head_sha: "abc",
          base_ref: "upstream/main",
          files_changed: 1,
          lines_added: 1,
          bytes_added: 27,
          violations: [],
          command_results: [],
        },
      });

      assert.equal(prUrl, "https://github.com/acme/widget/pull/101");
      assert.equal(existsSync(join(worktreePath, ".docket")), false);

      // cleanAllWorktrees when workspaces dir does not exist returns 0
      rmSync(join(docketHome, "workspaces"), { recursive: true, force: true });
      assert.equal(await cleanAllWorktrees(async () => true), 0);
    } finally {
      process.env.PATH = prevPath;
      if (prevHome === undefined) {
        delete process.env.DOCKET_HOME;
      } else {
        process.env.DOCKET_HOME = prevHome;
      }
      rmSync(root, { recursive: true, force: true });
    }
  });
});
