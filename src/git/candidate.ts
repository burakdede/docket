import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export function candidateTree(cwd?: string, head = "HEAD") {
  const directory = mkdtempSync(join(tmpdir(), "docket-index-"));
  const env = { ...process.env, GIT_INDEX_FILE: join(directory, "index") };
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();

  try {
    git("read-tree", head);
    // A literal ignored directory makes git add fail even in an exclusion.
    git("add", "--all", "--", ":/", ":(top,exclude)[.]docket", ":(top,exclude)[.]docket/*");
    return git("write-tree");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

/** Keep the latest working tree snapshot reachable without moving HEAD or staging user files. */
export function captureCandidate(cwd?: string) {
  const git = (...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  const head = git("rev-parse", "HEAD");
  const tree = candidateTree(cwd, head);
  const commit = git("commit-tree", tree, "-p", head, "-m", "Capture local verification candidate");
  git("update-ref", "refs/worktree/docket/candidate", commit);
  return { head, tree, commit };
}
