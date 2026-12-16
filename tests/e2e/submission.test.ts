import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { it } from "node:test";
import assert from "node:assert/strict";
import { current } from "../../src/github/work.js";
import { recordVerification, remember } from "../../src/git/workspace.js";
import { submit, verifyWorkspace } from "../../src/git/submission.js";
import { evaluateAccess } from "../../src/core/policy.js";
import { issueSchema } from "../../src/core/decision.js";

it("publishes only the reviewed candidate and retains the template and user index", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "docket-submit-"));
  const git = (...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();
  try {
    git("init", "-b", "main");
    git("config", "user.name", "Test");
    git("config", "user.email", "test@example.com");
    const template = "## Testing\n\n<!-- evidence -->\n\n## Disclosure\n- [ ] Signed off\n";
    writeFileSync(join(cwd, "PULL_REQUEST_TEMPLATE.md"), template);
    git("add", ".");
    git("commit", "-m", "Add template");
    const work = { issue: "owner/repo#42", base: git("rev-parse", "HEAD"), actor: 1, repo: 2,
      revision: 1, digest: "brief", agent: "codex" as const };
    const live: NonNullable<ReturnType<typeof current>> = {
      contributions: { description: "standard", ai_disclosure: "project" },
      agentAccess: { allowed: true }, actor: { id: 1, login: "sam" }, branch: "main", heading: "Testing", digest: "brief",
      scope: undefined, kind: "native", action: "START", url: "issue",
      facts: issueSchema.parse({ schema: "docket.issue/v1", issue: 42, mode: "select", repository_id: 2,
        revision: 1, state: "owned", holder_id: 1, holder_login: "sam", expires_at: null, primary_pr: null,
        related_prs: [], goal: "Count files", exclude: [], evidence: "Show before and after", scope: null,
        reason: "assigned", observed_at: new Date().toISOString() }),
    };
    let pushed = "";
    let remote = work.base;
    const services: Parameters<typeof submit>[3] = {
      current: () => live, api: () => ({ sha: remote }),
      publish: (_, draft) => { pushed = draft.commit; return "url"; },
    };
    const run = (confirm: Parameters<typeof submit>[2]) => submit(cwd, {}, confirm, services);
    await assert.rejects(run(async () => true), /workspace/);
    remember(cwd, work);
    await assert.rejects(run(async () => true), /verify/);
    const path = join(cwd, "a.txt");
    writeFileSync(path, "staged");
    git("add", ".");
    writeFileSync(path, "unstaged");
    const index = readFileSync(join(cwd, ".git/index"));
    writeFileSync(join(cwd, "parser.test.ts"), "test");
    const report = verifyWorkspace(cwd, work, { evidence: "0 to 2" }, services.current);
    assert.equal(report.passed, true);
    recordVerification(cwd, work, live.scope, { ...report, evidence: "TODO" });
    await assert.rejects(run(async () => true), /observation/);
    recordVerification(cwd, work, live.scope, report);
    live.contributions = { description: "human", ai_disclosure: "required" };
    const bodyFile = cwd + ".md";
    const custom = (body: string) => {
      writeFileSync(bodyFile, body);
      return submit(cwd, { bodyFile }, async preview => {
        assert.equal(preview.draft.body, body);
        assert.equal(preview.disclosureRequired, true);
        assert.match(preview.summary, /parser.test.ts/);
        assert.match(preview.summary, /remote CI/);
        assert.match(preview.summary, /Could not reproduce/);
        assert.ok(preview.evidence?.includes("https://example.org/run"));
        assert.doesNotMatch(preview.draft.body, /Assisted by|Agent observation/);
        return false;
      }, services);
    };
    try {
      await assert.rejects(run(async () => true), /--body-file/);
      await assert.rejects(submit(cwd, { bodyFile: path }, async () => true, services), /outside/);
      const text = "Fixes #42\r\n\r\nI count new files to include local changes.\r\n\r\n" +
        template.replace("<!-- evidence -->", "Could not reproduce on [Linux](https://example.org/run).").replaceAll("\n", "\r\n");
      await assert.rejects(custom("Fixes #42\n\n" + template), /description|observation/);
      await assert.rejects(custom(text.replace("Fixes #42", "Resolves #24")), /Fixes #42/);
      await assert.rejects(custom(text + "\nCloses: other/repo#42"), /Fixes #42/);
      await assert.rejects(custom(text.replace("Fixes #42", "> Fixes #42")), /Fixes #42/);
      await assert.rejects(custom(text.replace("I count new files to include local changes.", "")), /own words/);
      await assert.rejects(custom(text.replace("Could not reproduce on [Linux](https://example.org/run).", "TODO")), /Testing/);
      await custom(text);
      let prepared = false;
      await submit(cwd, { prepareBody: async starter => {
        assert.equal(starter, "Fixes #42\n\n" + template);
        writeFileSync(bodyFile, text);
        prepared = true;
        return bodyFile;
      } }, async preview => {
        assert.equal(preview.draft.body, text);
        return false;
      }, services);
      assert.equal(prepared, true);
      await custom(text.replace("Fixes #42", "RESOLVES: owner/repo#42"));
      await assert.rejects(submit(cwd, { bodyFile }, async () => {
        writeFileSync(bodyFile, "different");
        return true;
      }, services), /body changed/);
      assert.equal(pushed, "");
    } finally {
      rmSync(bodyFile, { force: true });
    }
    live.contributions = { description: "standard", ai_disclosure: "project" };
    recordVerification(cwd, work, live.scope, {
      ...report, evidence: "Agent observation — TODO\n\nLocal verification commands passed: 2",
    }, true);
    await assert.rejects(run(async () => true), /observation or limitation/);
    assert.equal(pushed, "");
    recordVerification(cwd, work, live.scope, { ...report, evidence: "Agent observation — 0 to 2" }, true);
    await run(async preview => {
      assert.equal(preview.evidenceDraft, "Agent observation — 0 to 2");
      assert.match(preview.draft.body, /Agent observation — 0 to 2/);
      return false;
    });
    writeFileSync(path, "changed after agent");
    await assert.rejects(run(async () => true), /candidate changed/);
    writeFileSync(path, "unstaged");
    recordVerification(cwd, work, live.scope, { ...report, evidence: null }, true);
    await assert.rejects(run(async () => true), /observation/);
    recordVerification(cwd, work, live.scope, report);
    assert.equal(await run(async ({ patch, draft }) => {
      assert.match(patch, /\+unstaged/);
      assert.match(draft.body, /## Testing\n\n0 to 2/);
      assert.match(draft.body, /- \[ \] Signed off/);
      assert.match(draft.body, /Assisted by codex/);
      return false;
    }), undefined);
    await assert.rejects(run(async () => { writeFileSync(path, "drift"); return true; }), /candidate changed/);
    writeFileSync(path, "unstaged");
    await assert.rejects(run(async () => { remote = "b".repeat(40); return true; }), /base/);
    remote = work.base;
    await assert.rejects(run(async () => { live.digest = "changed"; return true; }), /brief/);
    live.digest = work.digest;
    const deny = () => { live.agentAccess = evaluateAccess(["starter"], "agent", ["starter"]); };
    await assert.rejects(run(async () => { deny(); return true; }), /manual work/);
    await assert.rejects(run(async () => true), /manual work/);
    assert.throws(() => verifyWorkspace(cwd, work, {}, services.current), /manual work/);
    assert.equal(readFileSync(path, "utf8"), "unstaged");
    live.agentAccess = { allowed: true };
    assert.equal(pushed, "");
    assert.equal(await run(async () => true), "url");
    assert.equal(pushed, report.candidate_commit);
    assert.equal(git("show", pushed + ":a.txt"), "unstaged");
    assert.deepEqual(readFileSync(join(cwd, ".git/index")), index);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

it("recovers a lost draft response using the exact fork branch and never force pushes", async () => {
  const { publish } = await import("../../src/git/submission.js");
  const cwd = mkdtempSync(join(tmpdir(), "docket-draft-"));
  const old = process.env.PATH;
  const sha = "a".repeat(40);
  const draft = { repository: "owner/repo", actor: "sam", base: "main", branch: "docket/42-a",
    title: "Count files", body: "Fixes #42", commit: sha };
  try {
    process.env.PATH = cwd + ":" + old;
    writeFileSync(join(cwd, "git"), `#!/bin/sh
echo "$@" >>calls
case "$1" in
 ls-remote) if test -f remote; then printf '%s\\t%s\\n' "$(cat remote)" "$3"; fi ;;
 push) echo "${sha}" >remote ;;
 *) exit 1 ;;
esac
`, { mode: 0o755 });
    writeFileSync(join(cwd, "gh"), `#!/bin/sh
echo "$@" >>calls
case "$1" in
 repo) exit 0 ;;
 pr) touch created; exit 1 ;;
 api)
   case "$*" in
     *pulls*) if test -f created; then echo '[[{"head":{"sha":"${sha}"},"html_url":"https://github.com/owner/repo/pull/9"}]]'; else echo '[[]]'; fi ;;
     *) echo '{"parent":{"full_name":"owner/repo"}}' ;;
   esac ;;
esac
`, { mode: 0o755 });
    const previous = process.cwd();
    process.chdir(cwd);
    try {
      assert.match(publish(cwd, draft), /pull\/9$/);
      assert.match(publish(cwd, draft), /pull\/9$/);
      const calls = readFileSync("calls", "utf8");
      assert.equal(calls.match(/^push /gm)?.length, 1);
      assert.equal(calls.match(/^pr create --draft/gm)?.length, 1);
      assert.doesNotMatch(calls, /--force/);
      writeFileSync("remote", "other");
      assert.throws(() => publish(cwd, draft), /already exists/);
      assert.throws(() => publish(cwd, { ...draft, actor: "owner" }), /separate/);
    } finally {
      process.chdir(previous);
    }
  } finally {
    process.env.PATH = old;
    rmSync(cwd, { recursive: true, force: true });
  }
});
