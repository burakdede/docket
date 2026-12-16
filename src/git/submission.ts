import { primary } from "../github/resume.js";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import { z } from "zod";
import { addEvidence, inspectBody, readEvidence } from "../core/evidence.js";
import { runAllGates } from "../gate/runner.js";
import { api } from "../github/read.js";
import { coordinates, current, requireAgentAccess, type Live } from "../github/work.js";
import { captureCandidate } from "./candidate.js";

import { file, git, recordVerification, receipt, sha, workspace, type Context } from "./workspace.js";

export function verifyWorkspace(cwd: string, work: Context, opts: { trustProject?: boolean; evidence?: string },
  resolve = current) {
  const live = resolve(coordinates(work.issue));
  if (live && (work.agent || work.assisted)) requireAgentAccess(live);
  if (!matches(work, live) || (work.pr && primary(coordinates(work.issue).repository, live).head !== work.pr.head)) {
    throw new DraftError("Refresh ownership and the brief with docket " + (work.pr ? "resume." : "grab."));
  }
  const report = runAllGates({ cwd, baseRef: work.base, revision: work.revision,
    trustBaseConfig: true, trustProject: opts.trustProject, evidence: opts.evidence });
  return recordVerification(cwd, work, live.scope, report);
}

function matches(work: Context, live?: Live): live is Live {
  return !!live && (work.pr ? live.action === "RESUME" && live.facts.primary_pr === work.pr.number : live.action === "START") && live.actor.id === work.actor && live.digest === work.digest &&
    live.facts.repository_id === work.repo && live.facts.revision === work.revision;
}

export class DraftError extends Error {}

function readBody(cwd: string, path: string) {
  const root = realpathSync(git(cwd, "rev-parse", "--show-toplevel").trimEnd());
  try {
    const file = realpathSync(resolve(cwd, path));
    const stat = statSync(file);
    if (!relative(root, file).startsWith(".." + sep) || !stat.isFile() || stat.size > 65536) {
      throw new DraftError("Choose a regular --body-file outside the checkout, at most 64 KiB.");
    }
    const body = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(readFileSync(file));
    if (body.includes("\0")) throw new DraftError("Remove NUL characters from --body-file.");
    return body;
  } catch (error) {
    if (error instanceof DraftError) throw error;
    throw new DraftError("Check that --body-file is readable UTF-8 and retry.");
  }
}

function readTemplate(cwd: string, base: string, selected?: string) {
  const files = git(cwd, "ls-tree", "-r", "--name-only", "-z", base).split("\0")
    .filter((name) => /^(?:(?:\.github|docs)\/)?pull_request_template(?:\.md|\/[^/]+\.md)$/i.test(name));
  if (selected && !files.includes(selected)) throw new DraftError("Unknown PR template");
  if (files.length > 1 && !selected) throw new DraftError("Choose a PR template with --template.");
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
  evidence?: string;
  evidenceDraft?: string;
  disclosureRequired?: boolean;
}

export async function submit(cwd: string, opts: { template?: string; title?: string; bodyFile?: string; prepareBody?: (starter: string) => Promise<string> },
  confirm: (preview: SubmissionPreview) => Promise<boolean>,
  services = { current, api, publish }) {
  const work = workspace(cwd);
  if (!work) throw new DraftError("Run submit inside a Docket workspace.");
  if (work.pr) throw new DraftError("Update the existing PR after reviewing the diff.");
  const path = file(cwd, "verified");
  const record = existsSync(path) && receipt.safeParse(JSON.parse(readFileSync(path, "utf8")));
  if (!record || !record.success) throw new DraftError("Run docket verify with evidence first.");
  const saved = record.data;
  const target = coordinates(work.issue);
  function refresh() {
    const live = services.current(target);
    if (live && (work!.agent || saved.agent || work!.assisted || saved.assisted)) requireAgentAccess(live);
    if (!matches(work!, live) || !matches(saved, live) || saved.issue !== work!.issue ||
        saved.base !== work!.base || saved.agent !== work!.agent || !!saved.assisted !== !!work!.assisted) throw new DraftError("Ownership or brief changed.");
    const meta = z.object({ sha }).parse(services.api(
      `repos/${target.repository}/commits/${encodeURIComponent(live.branch)}`));
    const candidate = captureCandidate(cwd);
    if (meta.sha !== saved.base || candidate.tree !== saved.tree || candidate.head !== saved.head ||
        git(cwd, "show", "-s", "--format=%T %P", saved.commit).trim() !== saved.tree + " " + saved.head) {
      throw new DraftError("The base or candidate changed. Verify again.");
    }
    return live;
  }
  const live = refresh();
  const template = readTemplate(cwd, saved.base, opts.template);
  const title = opts.title ?? live.facts.goal.split("\n")[0]!.slice(0, 100);
  if (!title.trim() || /[\r\n]/.test(title)) throw new DraftError("Provide a one-line title.");
  const link = "Fixes #" + target.issueNumber;
  const human = live.contributions.description === "human";
  const disclosureRequired = live.contributions.ai_disclosure === "required";
  const newline = template.includes("\r\n") ? "\r\n" : "\n";
  const starter = link + newline.repeat(2) + template;
  const bodyFile = opts.bodyFile ?? (human ? await opts.prepareBody?.(starter) : undefined);
  let body: string;
  if (bodyFile !== undefined) {
    body = readBody(cwd, bodyFile);
  } else if (human) {
    throw new DraftError(`Write your description outside the checkout with ${link} and ## ${live.heading}. Retry with docket submit --body-file <path>.`);
  } else {
    const content = addEvidence(template, saved.evidence, live.heading);
    if (saved.agentDraft && (!saved.evidence || content === template)) {
      throw new DraftError("Provide your observation with docket verify --evidence.");
    }
    const disclosure = saved.agent && !disclosureRequired ? "Assisted by " + saved.agent + "." : "";
    body = [link, disclosure, content].filter(Boolean).join(newline.repeat(2));
  }
  let details, evidence;
  try {
    details = inspectBody(body, live.heading);
    evidence = readEvidence(body, live.heading);
  } catch {
    throw new DraftError(`Keep one ## ${live.heading} section and retry.`);
  }
  const [targetLink] = details.targets;
  if (details.targets.length !== 1 || (targetLink !== "#" + target.issueNumber &&
      targetLink !== target.repository.toLowerCase() + "#" + target.issueNumber)) {
    throw new DraftError(`Use exactly one closing link, ${link}, in the PR body.`);
  }
  if (!evidence.reports.length) throw new DraftError(`Add an observation or limitation under ## ${live.heading} before submitting.`);
  if (human) {
    const original = new Set(inspectBody(template, live.heading).prose);
    if (!details.prose.some(text => !original.has(text))) {
      throw new DraftError("Explain the motivation, approach and limitations in your own words outside the evidence section.");
    }
  }
  const draft: Draft = {
    repository: target.repository, actor: live.actor.login, branch: `docket/${target.issueNumber}-${saved.commit.slice(0, 12)}`,
    base: live.branch, commit: saved.commit, title, body,
  };
  const patch = git(cwd, "diff", "--no-ext-diff", "--no-textconv", "--binary", saved.base + "..." + saved.commit);
  if (!patch) throw new DraftError("No changes to submit.");
  const changes = git(cwd, "diff", "--name-status", "-z", "--no-renames", saved.base + "..." + saved.commit).split("\0");
  const files = changes.filter((_, index) => index % 2 === 1).map((name, index) => {
    const status = changes[index * 2];
    const kind = /(^|\/)\.github\/workflows\//.test(name) ? "CI"
      : /(^|\/)(tests?|__tests__|spec)\/|\.(test|spec)\./i.test(name) ? "test" : "";
    const action = status === "A" ? "New" : status === "D" ? "Deleted" : "Changed";
    return [action, kind, "·", JSON.stringify(name).slice(1, -1)].filter(Boolean).join(" ");
  });
  const unchecked = saved.unchecked?.filter(item => item !== "path scope" && item !== "local tests not configured");
  const summary = [
    `${work.issue} · ${title}`,
    `Draft from ${draft.actor}:${draft.branch} into ${draft.repository}:${draft.base}`,
    title !== live.facts.goal && `Goal · ${live.facts.goal}`,
    ...files,
    `Ownership confirmed · revision ${saved.revision} unchanged`,
    live.scope ? "Paths within configured scope" : "No path scope configured",
    ...(saved.commands.length ? saved.commands.map(cmd => "Passed locally · " + cmd) : ["No local commands ran"]),
    "Unchecked · " + (unchecked?.join(", ") || "test quality, remote CI"),
    "Requested · " + live.facts.evidence,
    ...evidence.reports.filter(text => !evidence.limitations.includes(text)).slice(0, 2)
      .map(text => "Observation · " + (text.length > 240 ? text.slice(0, 240) + "…" : text)),
    ...evidence.limitations.map(text => "Limitation · " + text),
    live.facts.review && "Reviewer decides · " + live.facts.review,
    "Check what changed, why it helps and what remains uncertain.",
    saved.agent ? "Assisted by " + saved.agent : saved.assisted ? "Assisted in an existing session" : "",
  ].filter(Boolean).join("\n");
  const preview = { draft, patch, summary, evidence: details.evidence, disclosureRequired,
    ...(saved.agentDraft && bodyFile === undefined && { evidenceDraft: saved.evidence }) };
  if (!await confirm(preview)) return;
  if (bodyFile !== undefined && readBody(cwd, bodyFile) !== body) {
    throw new DraftError("The PR body changed. Preview it again before submitting.");
  }
  const latest = refresh();
  if (latest.branch !== draft.base || latest.actor.login !== draft.actor) throw new DraftError("Publication target changed.");
  return services.publish(cwd, draft);
}

export function publish(cwd: string, draft: Draft) {
  const gh = (...args: string[]) => execFileSync("gh", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();
  const { repository, actor, branch, base, title, body, commit } = draft;
  const fork = actor + "/" + repository.split("/")[1];
  if (fork.toLowerCase() === repository.toLowerCase()) throw new DraftError("Use a separate contributor fork.");
  gh("repo", "fork", repository, "--remote=false");
  const parent = z.object({ parent: z.object({ full_name: z.string() }) }).parse(api("repos/" + fork));
  if (parent.parent.full_name.toLowerCase() !== repository.toLowerCase()) throw new DraftError("Unexpected fork parent.");
  const remote = `https://github.com/${fork}.git`;
  const ref = "refs/heads/" + branch;
  const prior = git(cwd, "ls-remote", remote, ref).trim();
  if (prior && prior !== commit + "\t" + ref) throw new DraftError("Fork branch already exists.");
  if (!prior) git(cwd, "push", remote, commit + ":" + ref);
  if (git(cwd, "ls-remote", remote, ref).trim() !== commit + "\t" + ref) {
    throw new DraftError("Fork branch changed. Inspect the remote before retrying.");
  }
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
    throw new DraftError("Draft creation unconfirmed. Retry submit to recover the pushed branch.");
  }
}
