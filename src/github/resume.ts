import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";
import { candidateTree } from "../git/candidate.js";
import { file, git, receipt, sha, workspace } from "../git/workspace.js";
import { relationships } from "./relationships.js";
import { api } from "./read.js";
import type { Live } from "./work.js";

const pull = z.object({
  state: z.literal("open"), user: z.object({ id: z.int() }), base: z.object({ ref: z.string() }),
  head: z.object({ sha, ref: z.string().regex(/^[\w][\w./-]*$/), repo: z.object({ full_name: z.string() }) }),
});
const review = z.object({ state: z.string(), body: z.string().nullish(), commit_id: sha.nullish() });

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

export function reviewContext(repository: string, pr: ReturnType<typeof primary>, read = api) {
  const path = `repos/${repository}/pulls/${pr.number}`;
  const reviews = z.array(review).parse(read(path + "/reviews?per_page=100", true));
  const threads = relationships(repository).openThreads(pr.number);
  const last = reviews.findLast(item => item.commit_id)?.commit_id;
  const url = "https://github.com/" + repository;
  const feedback = [
    `PR #${pr.number} · fork/${pr.branch} · ${pr.head} · ${url}/pull/${pr.number}`,
    last && last !== pr.head && `Changes since review: ${url}/compare/${last}...${pr.head}`,
    "Review history",
    ...reviews.map(item => `${item.state}: ${item.body ?? ""}`),
    `Open threads (${threads.length}) · latest reply in each`,
    ...threads.map(item => {
      const reply = item.comments.nodes[0];
      return `${item.path}: ${reply?.body ?? ""} ${reply?.url ?? ""}`;
    }),
    "Review the patch locally. Update this PR only. Do not push or open another PR.",
  ].filter(Boolean).join("\n");
  return feedback.replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, "");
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
