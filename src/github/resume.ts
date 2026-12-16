import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";
import { readEvidence } from "../core/evidence.js";
import { candidateTree } from "../git/candidate.js";
import { file, git, receipt, sha, workspace } from "../git/workspace.js";
import { relationships } from "./relationships.js";
import { api } from "./read.js";
import type { Live } from "./work.js";

const pull = z.object({
  state: z.literal("open"), user: z.object({ id: z.int() }), base: z.object({ ref: z.string() }),
  head: z.object({ sha, ref: z.string().regex(/^[\w][\w./-]*$/), repo: z.object({ full_name: z.string() }) }),
});
const review = z.object({
  user: z.object({ id: z.int().positive() }), state: z.string(), body: z.string().nullish(), commit_id: sha.nullish(),
});
const comparison = z.object({
  status: z.literal("ahead"), files: z.array(z.object({ filename: z.string(), status: z.string() })).min(1),
});

export function primary(repository: string, live: Live, read = api) {
  const number = live.facts.primary_pr;
  if (live.action !== "RESUME" || !number) throw new Error("No primary PR");
  const data = pull.parse(read(`repos/${repository}/pulls/${number}`));
  const fork = live.actor.login + "/" + repository.split("/")[1];
  if (data.user.id !== live.actor.id || data.base.ref !== live.branch ||
      data.head.repo.full_name.toLowerCase() !== fork.toLowerCase()) {
    throw new Error("Check the PR author, fork and target branch");
  }
  return { number, head: data.head.sha, branch: data.head.ref };
}

function changedFiles(repository: string, url: string, last: string | undefined, head: string, read: typeof api) {
  if (last === head) return ["No commits since the last review."];
  if (last) {
    try {
      const pair = last + "..." + head;
      const { files } = comparison.parse(read(`repos/${repository}/compare/${pair}`));
      return [
        `Changes since review · https://github.com/${repository}/compare/${pair}`,
        ...files.slice(0, 20).map(file => `${file.status} · ${file.filename}`),
        ...(files.length > 20 ? ["Showing the first 20 paths. Open the comparison for more."] : []),
      ];
    } catch {
      return [`Changes since review unavailable. Open the full diff · ${url}/files`];
    }
  }
  return [`No reviewed commit available. Open the full diff · ${url}/files`];
}

export function reviewContext(repository: string, pr: ReturnType<typeof primary>, heading: string,
  read = api, threads = relationships(repository).openThreads) {
  const path = `repos/${repository}/pulls/${pr.number}`;
  const reviews = z.array(review).parse(read(path + "/reviews?per_page=100", true));
  const open = threads(pr.number);
  const latest = new Map<number, z.infer<typeof review>>();
  for (const item of reviews) {
    if (["CHANGES_REQUESTED", "APPROVED", "DISMISSED"].includes(item.state)) latest.set(item.user.id, item);
  }
  const requests = [...latest.values()].filter(item => item.state === "CHANGES_REQUESTED");
  const last = reviews.findLast(item => item.commit_id && item.state !== "PENDING")?.commit_id ?? undefined;
  const url = `https://github.com/${repository}/pull/${pr.number}`;
  const changes = changedFiles(repository, url, last, pr.head, read);
  const current = pull.extend({ body: z.string().nullish() }).parse(read(path));
  if (current.head.sha !== pr.head || current.head.ref !== pr.branch) throw new Error("PR moved");
  let evidence;
  try {
    evidence = readEvidence(current.body ?? "", heading).reports.join(" ").slice(0, 1000);
  } catch {
    evidence = "Check duplicate evidence headings on the PR.";
  }
  const feedback = [
    `PR #${pr.number} · fork/${pr.branch} · ${url}`,
    last && "Reviewed " + last, "Head " + pr.head,
    ...changes,
    `Open change requests (${requests.length})`,
    ...requests.map(item => `- ${item.body || "Read the review on GitHub."}`),
    `Open threads (${open.length}) · latest reply in each`,
    ...open.map(item => {
      const reply = item.comments.nodes[0];
      return `${item.path}: ${reply?.body ?? ""} ${reply?.url ?? ""}`;
    }),
    evidence && "PR evidence · freshness unknown · " + evidence,
    "Refresh the evidence. A response requests another review. The reviewer decides what is resolved.",
    "Only the author should push to this fork branch and update the existing PR.",
  ].filter(Boolean).join("\n");
  return feedback.replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, "");
}

/** A local receipt describes only the exact candidate that was verified. */
export function priorEvidence(original: string, live: Live, repository: string) {
  const path = file(original, "verified");
  if (!existsSync(path)) return "";
  const result = receipt.safeParse(JSON.parse(readFileSync(path, "utf8")));
  if (!result.success) return "";
  const saved = result.data;
  if (saved.actor !== live.actor.id || saved.repo !== live.facts.repository_id ||
      saved.issue !== repository + "#" + live.facts.issue || !saved.evidence) return "";
  return `Previous local report at ${saved.commit} · ${saved.evidence.slice(0, 1000)}`;
}

export function resumeWorkspace(original: string, repository: string, pr: ReturnType<typeof primary>, live: Live) {
  const path = original + "-pr-" + pr.number;
  const branch = "docket/issue-" + live.facts.issue + "-pr-" + pr.number;
  if (!existsSync(path)) {
    const prior = workspace(original);
    const head = git(original, "rev-parse", "HEAD").trim();
    if (prior && (prior.actor !== live.actor.id || prior.repo !== live.facts.repository_id)) throw new Error("Wrong checkout");
    const base = prior?.base ?? git(original, "rev-parse", "--verify", "--end-of-options",
      "refs/remotes/upstream/" + live.branch).trim();
    if (git(original, "status", "--porcelain") || (head !== base && head !== pr.head)) {
      // Submission preserves the original index, so even published files can appear dirty.
      const saved = receipt.parse(JSON.parse(readFileSync(file(original, "verified"), "utf8")));
      if (saved.commit !== pr.head || saved.head !== head || candidateTree(original) !== saved.tree) {
        throw new Error("Unpublished edits");
      }
    }
    git(original, "fetch", "--no-tags", "https://github.com/" + repository + ".git", "refs/pull/" + pr.number + "/head");
    if (git(original, "rev-parse", "FETCH_HEAD").trim() !== pr.head) throw new Error("PR moved");
    git(original, "worktree", "add", "-b", branch, path, pr.head);
  }
  if (git(path, "rev-parse", "--path-format=absolute", "--git-common-dir") !==
      git(original, "rev-parse", "--path-format=absolute", "--git-common-dir") ||
      git(path, "branch", "--show-current").trim() !== branch ||
      git(path, "rev-parse", "HEAD").trim() !== pr.head || git(path, "status", "--porcelain")) {
    throw new Error("PR workspace diverged");
  }
  return path;
}
