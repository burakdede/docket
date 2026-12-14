import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  acquireLease,
  extractBotLeaseState,
  getAuthenticatedUser,
  getDefaultBranch,
  GITHUB_ACTIONS_BOT_ID,
  postReleaseComment,
  type GhClient,
} from "../fixtures/legacy/lease.js";
import { parseIssueUrl, resolveRepoFromGitRemote } from "../../src/github/lease.js";

describe("parseIssueUrl", () => {
  it("parses standard GitHub issue URLs with optional query or fragment", () => {
    assert.deepEqual(parseIssueUrl("https://github.com/acme/widget-js/issues/42"), {
      owner: "acme",
      repo: "widget-js",
      issueNumber: 42,
    });
    assert.deepEqual(
      parseIssueUrl("https://github.com/acme/widget.ts/issues/108?utm=1#issuecomment-2"),
      {
        owner: "acme",
        repo: "widget.ts",
        issueNumber: 108,
      }
    );
  });

  it("parses owner/repo#N and owner/repo/issues/N shorthands", () => {
    assert.deepEqual(parseIssueUrl("acme/widget#42"), {
      owner: "acme",
      repo: "widget",
      issueNumber: 42,
    });
    assert.deepEqual(parseIssueUrl("acme/widget/issues/99"), {
      owner: "acme",
      repo: "widget",
      issueNumber: 99,
    });
  });

  it("auto-expands #N and N from local git remote", () => {
    const dir = mkdtempSync(join(tmpdir(), "docket-remote-test-"));
    try {
      execFileSync("git", ["init"], { cwd: dir, stdio: "pipe" });
      execFileSync("git", ["remote", "add", "origin", "git@github.com:acme/widget.git"], {
        cwd: dir,
        stdio: "pipe",
      });
      assert.deepEqual(parseIssueUrl("#42", { cwd: dir }), {
        owner: "acme",
        repo: "widget",
        issueNumber: 42,
      });
      assert.deepEqual(parseIssueUrl("42", { cwd: dir }), {
        owner: "acme",
        repo: "widget",
        issueNumber: 42,
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("rejects non-issue or non-GitHub URLs", () => {
    assert.throws(() => parseIssueUrl("https://github.com/acme/widget/pull/5"), /Invalid issue/);
    assert.throws(() => parseIssueUrl("https://gitlab.com/acme/widget/issues/5"), /Invalid issue/);
  });
});

describe("extractBotLeaseState", () => {
  it("ignores spoofed human comments and trusts only github-actions[bot] (41898282)", () => {
    const spoofed = {
      user: { id: 999999 },
      body: '<!-- docket:state {"v":1,"status":"leased","holder":"mallory","expires_at":"2099-01-01T00:00:00.000Z"} -->',
    };
    const legitimate = {
      user: { id: GITHUB_ACTIONS_BOT_ID },
      body: '<!-- docket:state {"v":1,"status":"available","holder":null,"expires_at":null} -->',
    };

    assert.equal(extractBotLeaseState([spoofed]), null);
    const state = extractBotLeaseState([legitimate, spoofed]);
    assert.equal(state?.status, "available");
    assert.equal(state?.holder, null);
  });
});

describe("acquireLease & postReleaseComment", () => {
  const futureIso = new Date(Date.now() + 60 * 60_000).toISOString();
  const pastIso = new Date(Date.now() - 60_000).toISOString();

  it("fast-fails without posting /claim when leased to another user", async () => {
    const calls: string[][] = [];
    const gh: GhClient = {
      exec(args) {
        calls.push(args);
        if (args[1]?.endsWith("/issues/7")) {
          return JSON.stringify({
            title: "Fix bug",
            body: "Details",
            labels: [{ name: "agent-ready" }],
          });
        }
        return JSON.stringify([
          {
            user: { id: GITHUB_ACTIONS_BOT_ID },
            body: `<!-- docket:state {"v":1,"status":"leased","holder":"bob","expires_at":"${futureIso}"} -->`,
          },
        ]);
      },
    };

    await assert.rejects(() => acquireLease("acme", "repo", 7, "alice", { gh }), /leased to @bob/);
    assert.equal(
      calls.some((c) => c[0] === "issue" && c[1] === "comment"),
      false
    );
  });

  it("returns immediately if actor already holds an active lease", async () => {
    const calls: string[][] = [];
    const gh: GhClient = {
      exec(args) {
        calls.push(args);
        if (args[1]?.endsWith("/issues/7")) {
          return JSON.stringify({ title: "Fix", body: "Body", labels: [{ name: "agent-ready" }] });
        }
        return JSON.stringify([
          {
            user: { id: GITHUB_ACTIONS_BOT_ID },
            body: `<!-- docket:state {"v":1,"status":"leased","holder":"alice","expires_at":"${futureIso}"} -->`,
          },
        ]);
      },
    };

    const res = await acquireLease("acme", "repo", 7, "alice", { gh });
    assert.equal(res.lease.holder, "alice");
    assert.equal(
      calls.some((c) => c[0] === "issue"),
      false
    );
  });

  it("reclaims expired lease, posts /claim, and confirms bot reply", async () => {
    let claimed = false;
    const gh: GhClient = {
      exec(args) {
        if (args[0] === "issue" && args[1] === "comment") {
          claimed = true;
          return "";
        }
        if (args[1]?.endsWith("/issues/9")) {
          return JSON.stringify({ title: "Task", body: "Spec", labels: [{ name: "agent-ready" }] });
        }
        return JSON.stringify([
          {
            user: { id: GITHUB_ACTIONS_BOT_ID },
            body: claimed
              ? `<!-- docket:state {"v":1,"status":"leased","holder":"alice","expires_at":"${futureIso}"} -->`
              : `<!-- docket:state {"v":1,"status":"leased","holder":"bob","expires_at":"${pastIso}"} -->`,
          },
        ]);
      },
    };

    const res = await acquireLease("acme", "repo", 9, "alice", {
      gh,
      sleep: async () => {},
    });
    assert.equal(claimed, true);
    assert.equal(res.lease.holder, "alice");
  });

  it("posts /release comment via postReleaseComment", () => {
    const calls: string[][] = [];
    const gh: GhClient = {
      exec(args) {
        calls.push(args);
        return "";
      },
    };
    postReleaseComment("acme", "repo", 12, gh);
    assert.deepEqual(calls[0], [
      "issue",
      "comment",
      "12",
      "--repo",
      "acme/repo",
      "--body",
      "/release",
    ]);
  });

  it("handles getAuthenticatedUser, getDefaultBranch, missing agent-ready, pr_submitted, race loss, and timeout", async () => {
    const ghMeta: GhClient = {
      exec(args) {
        if (args[1] === "user") return "octocat\n";
        if (args[1] === "repos/acme/widget") return "main\n";
        return "";
      },
    };
    assert.equal(getAuthenticatedUser(ghMeta), "octocat");
    assert.equal(getDefaultBranch("acme", "widget", ghMeta), "main");

    // Missing agent-ready
    const ghNoLabel: GhClient = {
      exec: (args) =>
        args[1]?.endsWith("/issues/1")
          ? JSON.stringify({ title: "T", body: "B", labels: [] })
          : JSON.stringify([]),
    };
    await assert.rejects(
      () => acquireLease("acme", "widget", 1, "alice", { gh: ghNoLabel }),
      /not labeled 'agent-ready'/
    );

    // Already pr_submitted
    const ghPrSubmitted: GhClient = {
      exec: (args) =>
        args[1]?.endsWith("/issues/2")
          ? JSON.stringify({ title: "T", body: "B", labels: [{ name: "agent-ready" }] })
          : JSON.stringify([
              {
                user: { id: GITHUB_ACTIONS_BOT_ID },
                body: '<!-- docket:state {"v":1,"status":"pr_submitted","holder":"bob","expires_at":null,"pr_number":77} -->',
              },
            ]),
    };
    await assert.rejects(
      () => acquireLease("acme", "widget", 2, "alice", { gh: ghPrSubmitted }),
      /verified PR \(#77\)/
    );

    // Lost lease race during polling
    let commented = false;
    const ghRaceLost: GhClient = {
      exec(args) {
        if (args[0] === "issue") {
          commented = true;
          return "";
        }
        if (args[1]?.endsWith("/issues/3")) {
          return JSON.stringify({ title: "T", body: "B", labels: [{ name: "agent-ready" }] });
        }
        return JSON.stringify(
          commented
            ? [
                {
                  user: { id: GITHUB_ACTIONS_BOT_ID },
                  body: `<!-- docket:state {"v":1,"status":"leased","holder":"eve","expires_at":"${futureIso}"} -->`,
                },
              ]
            : []
        );
      },
    };
    await assert.rejects(
      () => acquireLease("acme", "widget", 3, "alice", { gh: ghRaceLost, sleep: async () => {} }),
      /Lost lease race.*@eve/
    );

    // Timeout waiting for confirmation
    const ghTimeout: GhClient = {
      exec(args) {
        if (args[0] === "issue") return "";
        if (args[1]?.endsWith("/issues/4")) {
          return JSON.stringify({ title: "T", body: "B", labels: [{ name: "agent-ready" }] });
        }
        return JSON.stringify([]);
      },
    };
    await assert.rejects(
      () =>
        acquireLease("acme", "widget", 4, "alice", {
          gh: ghTimeout,
          sleep: async () => new Promise((r) => setTimeout(r, 15)),
          timeoutMs: 10,
        }),
      /Timed out waiting/
    );

    // Non-GitHub remote resolution returns null and #N throws
    const noGhDir = mkdtempSync(join(tmpdir(), "docket-nogh-"));
    try {
      assert.equal(resolveRepoFromGitRemote(noGhDir), null);
      assert.throws(() => parseIssueUrl("#42", { cwd: noGhDir }), /Cannot resolve repository/);
    } finally {
      rmSync(noGhDir, { recursive: true, force: true });
    }

    // Exercise defaultGhClient with a temporary gh shim on PATH
    const shimDir = mkdtempSync(join(tmpdir(), "docket-ghshim-"));
    const prevPath = process.env.PATH ?? "";
    process.env.PATH = `${shimDir}:${prevPath}`;
    try {
      const ghBin = join(shimDir, "gh");
      writeFileSync(ghBin, '#!/bin/sh\necho "shim-user"\n', "utf8");
      chmodSync(ghBin, 0o755);
      assert.equal(getAuthenticatedUser(), "shim-user");
      assert.equal(getDefaultBranch("acme", "widget"), "shim-user");
      postReleaseComment("acme", "widget", 42);
    } finally {
      process.env.PATH = prevPath;
      rmSync(shimDir, { recursive: true, force: true });
    }
  });
});
