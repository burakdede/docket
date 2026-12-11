import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  cleanAllWorktrees,
  formatCommitMessage,
  formatPrBody,
  getWorktreePath,
  prepareIssueWorktree,
  removeIssueWorktree,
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

  it("creates bare mirror + worktree, hides .docket/ from git status, resets cleanly, and cleans up", () => {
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

      // Re-running prepareIssueWorktree cleanly resets the worktree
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
      const statusAfterReset = execFileSync("git", ["-C", prep2.worktreePath, "status", "--short"], {
        encoding: "utf8",
      }).trim();
      assert.equal(statusAfterReset, "");

      // Remove and cleanAllWorktrees
      assert.equal(cleanAllWorktrees(), 1);
      removeIssueWorktree("acme", "widget", 15);
      assert.equal(cleanAllWorktrees(), 0);
    } finally {
      if (prevHome === undefined) {
        delete process.env.DOCKET_HOME;
      } else {
        process.env.DOCKET_HOME = prevHome;
      }
      rmSync(root, { recursive: true, force: true });
    }
  });
});
