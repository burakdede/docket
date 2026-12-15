import { primary } from "../github/resume.js";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { addEvidence, readEvidence } from "../core/evidence.js";
import { inspectScope } from "../core/scope.js";
import { runAllGates } from "../gate/runner.js";
import { api } from "../github/read.js";
import { coordinates, current, type Live } from "../github/work.js";
import { captureCandidate } from "./candidate.js";

import { file, git, receipt, sha, workspace, type Context } from "./workspace.js";

export function verifyWorkspace(cwd: string, work: Context, opts: { trustProject?: boolean; evidence?: string },
  resolve = current) {
  const live = resolve(coordinates(work.issue));
  if (!matches(work, live) || (work.pr && primary(coordinates(work.issue).repository, live).head !== work.pr.head)) {
    throw new Error("Refresh ownership and the brief with docket " + (work.pr ? "resume." : "grab."));
  }
  const report = runAllGates({ cwd, baseRef: work.base, revision: work.revision,
    trustBaseConfig: true, trustProject: opts.trustProject, evidence: opts.evidence });
  const result = inspectScope(report.paths.map((filename) => ({ filename, status: "changed" })),
    report.paths.length, true, live.scope);
  if (result.state === "outside" || result.state === "attention") {
    report.passed = false;
    report.violations.push({ rule: "scope", message: result.outside?.join(", ") || "Check the complete file list." });
  }
  const path = file(cwd, "verified");
  writeFileSync(path, JSON.stringify(report.passed ? {
    ...work, commit: report.candidate_commit, tree: report.candidate_tree, head: report.head_sha,
    evidence: opts.evidence ?? "", policy: report.policy_digest,
    commands: report.command_results.map(result => result.command),
  } : null), { mode: 0o600 });
  return { ...report, scope: result, contract_hash: work.digest };
}

function matches(work: Context, live?: Live): live is Live {
  return !!live && (work.pr ? live.action === "RESUME" && live.facts.primary_pr === work.pr.number : live.action === "START") && live.actor.id === work.actor && live.digest === work.digest &&
    live.facts.repository_id === work.repo && live.facts.revision === work.revision;
}

function readTemplate(cwd: string, base: string, selected?: string) {
  const files = git(cwd, "ls-tree", "-r", "--name-only", "-z", base).split("\0")
    .filter((name) => /^(?:(?:\.github|docs)\/)?pull_request_template(?:\.md|\/[^/]+\.md)$/i.test(name));
  if (selected && !files.includes(selected)) throw new Error("Unknown PR template");
  if (files.length > 1 && !selected) throw new Error("Choose a PR template with --template.");
  const name = selected ?? files[0];
  return name ? git(cwd, "show", base + ":" + name) : "";
}

export interface Draft {
  repository: string;
  actor: string;
  branch: string;
  base: string;
  commit: string;
  body: string;
  title: string;
}

export interface SubmissionPreview {
  draft: Draft;
  patch: string;
  summary: string;
}

export async function submit(cwd: string, opts: { template?: string; title?: string },
  confirm: (preview: SubmissionPreview) => Promise<boolean>,
  services = { current, api, publish }) {
  const work = workspace(cwd);
  if (!work) throw new Error("Run submit inside a Docket workspace.");
  if (work.pr) throw new Error("Update the existing PR after reviewing the diff.");
  const path = file(cwd, "verified");
  const record = existsSync(path) && receipt.safeParse(JSON.parse(readFileSync(path, "utf8")));
  if (!record || !record.success) throw new Error("Run docket verify with evidence first.");
  const saved = record.data;
  const target = coordinates(work.issue);
  function refresh() {
    const live = services.current(target);
    if (!matches(work!, live) || !matches(saved, live) || saved.issue !== work!.issue ||
        saved.base !== work!.base || saved.agent !== work!.agent) throw new Error("Ownership or brief changed.");
    const meta = z.object({ sha }).parse(services.api(
      `repos/${target.repository}/commits/${encodeURIComponent(live.branch)}`));
    const candidate = captureCandidate(cwd);
    if (meta.sha !== saved.base || candidate.tree !== saved.tree || candidate.head !== saved.head ||
        git(cwd, "show", "-s", "--format=%T %P", saved.commit).trim() !== saved.tree + " " + saved.head) {
      throw new Error("The base or candidate changed. Verify again.");
    }
    return live;
  }
  const live = refresh();
  const template = readTemplate(cwd, saved.base, opts.template);
  const title = opts.title ?? live.facts.goal.split("\n")[0]!.slice(0, 100);
  if (!title.trim() || /[\r\n]/.test(title)) throw new Error("Provide a one-line title.");
  const disclosure = saved.agent ? "\n\nAssisted by " + saved.agent + "." : "";
  const content = addEvidence(template, saved.evidence, live.heading);
  if (!readEvidence(content, live.heading).reports.length) throw new Error("Provide an observation with verify --evidence.");
  const draft: Draft = {
    repository: target.repository, actor: live.actor.login, branch: `docket/${target.issueNumber}-${saved.commit.slice(0, 12)}`,
    base: live.branch, commit: saved.commit, title, body: `Fixes #${target.issueNumber}\n\n${content}${disclosure}`,
  };
  const patch = git(cwd, "diff", "--no-ext-diff", "--no-textconv", "--binary", saved.base + "..." + saved.commit);
  if (!patch) throw new Error("No changes to submit.");
  const stat = git(cwd, "diff", "--no-ext-diff", "--no-textconv", "--stat", saved.base + "..." + saved.commit);
  const summary = [
    `${work.issue} · ${title}`,
    `Draft from ${draft.actor}:${draft.branch} into ${draft.repository}:${draft.base}`,
    stat,
    `Ownership confirmed · revision ${saved.revision} unchanged`,
    live.scope ? "Paths within configured scope" : "No path scope configured",
    ...(saved.commands.length ? saved.commands.map(cmd => "Passed locally · " + cmd) : ["No local commands ran"]),
    "Evidence supplied · Review the observation before submitting.",
    saved.agent ? "Assisted by " + saved.agent : "",
  ].filter(Boolean).join("\n");
  if (!await confirm({ draft, patch, summary })) return;
  const latest = refresh();
  if (latest.branch !== draft.base || latest.actor.login !== draft.actor) throw new Error("Publication target changed.");
  return services.publish(cwd, draft);
}

export function publish(cwd: string, draft: Draft) {
  const gh = (...args: string[]) => execFileSync("gh", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();
  const { repository, actor, branch, base, title, body, commit } = draft;
  const fork = actor + "/" + repository.split("/")[1];
  if (fork.toLowerCase() === repository.toLowerCase()) throw new Error("Use a separate contributor fork.");
  gh("repo", "fork", repository, "--remote=false");
  const parent = z.object({ parent: z.object({ full_name: z.string() }) }).parse(api("repos/" + fork));
  if (parent.parent.full_name.toLowerCase() !== repository.toLowerCase()) throw new Error("Unexpected fork parent.");
  const remote = `https://github.com/${fork}.git`;
  const ref = "refs/heads/" + branch;
  const prior = git(cwd, "ls-remote", remote, ref).trim();
  if (prior && prior !== commit + "\t" + ref) throw new Error("Fork branch already exists.");
  if (!prior) git(cwd, "push", remote, commit + ":" + ref);
  const head = actor + ":" + branch;
  const lookup = () => z.array(z.object({ html_url: z.url(), head: z.object({ sha }) })).parse(
    api(`repos/${repository}/pulls?state=all&head=${encodeURIComponent(head)}&per_page=100`, true))
    .find((pr) => pr.head.sha === commit)?.html_url;
  const existing = lookup();
  if (existing) return existing;
  try {
    return gh("pr", "create", "--draft", "--repo", repository, "--head", head, "--base", base,
      "--title", title, "--body", body);
  } catch {
    const recovered = lookup();
    if (recovered) return recovered;
    throw new Error("Draft creation unconfirmed. Retry submit to recover the pushed branch.");
  }
}
