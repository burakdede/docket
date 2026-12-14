import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Keep the latest working tree snapshot reachable without moving HEAD or staging user files. */
export function captureCandidate(cwd?: string) {
  const directory = mkdtempSync(join(tmpdir(), "docket-index-"));
  const env = { ...process.env, GIT_INDEX_FILE: join(directory, "index") };
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();

  try {
    const head = git("rev-parse", "HEAD");
    git("read-tree", head);
    git("add", "--all", "--", ":/", ":(top,exclude).docket");
    const tree = git("write-tree");
    const commit = git("commit-tree", tree, "-p", head, "-m", "Capture local verification candidate");
    git("update-ref", "refs/worktree/docket/candidate", commit);
    return { head, tree, commit };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
