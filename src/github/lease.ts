import { execFileSync } from "node:child_process";
/**
 * Resolves `owner` and `repo` from a local git repository's `upstream` or `origin` GitHub remote.
 */
export function resolveRepoFromGitRemote(cwd?: string): { owner: string; repo: string } | null {
  for (const remote of ["upstream", "origin"]) {
    try {
      const remoteUrl = execFileSync("git", ["remote", "get-url", remote], {
        cwd,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
      const match = remoteUrl.match(/github\.com[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?$/i);
      if (match && match[1] && match[2]) {
        return { owner: match[1], repo: match[2] };
      }
    } catch {
      // Try next remote
    }
  }
  return null;
}

/**
 * Parses a GitHub issue reference into structured repository coordinates.
 * Accepts:
 * - Full URL: `https://github.com/<owner>/<repo>/issues/<number>`
 * - Shorthand: `<owner>/<repo>#<number>` or `<owner>/<repo>/issues/<number>`
 * - Local repo shorthand: `#<number>` or `<number>` (resolved from `upstream`/`origin` remote)
 */
export function parseIssueUrl(
  input: string,
  options: { cwd?: string } = {}
): { owner: string; repo: string; issueNumber: number } {
  const trimmed = input.trim();

  const urlMatch = trimmed.match(
    /^(?:https?:\/\/)?github\.com\/([\w.-]+)\/([\w.-]+)\/issues\/(\d+)(?:[/?#].*)?$/i
  );
  if (urlMatch && urlMatch[1] && urlMatch[2] && urlMatch[3]) {
    return {
      owner: urlMatch[1],
      repo: urlMatch[2],
      issueNumber: Number.parseInt(urlMatch[3], 10),
    };
  }

  const shortMatch = trimmed.match(/^([\w.-]+)\/([\w.-]+)(?:#|\/issues\/)(\d+)$/i);
  if (shortMatch && shortMatch[1] && shortMatch[2] && shortMatch[3]) {
    return {
      owner: shortMatch[1],
      repo: shortMatch[2],
      issueNumber: Number.parseInt(shortMatch[3], 10),
    };
  }

  const numMatch = trimmed.match(/^#?(\d+)$/);
  if (numMatch && numMatch[1]) {
    const repoCoords = resolveRepoFromGitRemote(options.cwd);
    if (!repoCoords) {
      throw new Error(
        `Cannot resolve repository for '${trimmed}'. Run inside a GitHub git repo or use 'owner/repo#${numMatch[1]}'.`
      );
    }
    return {
      ...repoCoords,
      issueNumber: Number.parseInt(numMatch[1], 10),
    };
  }

  throw new Error(
    `Invalid issue reference: '${input}'. Use 'owner/repo#42', '#42' (inside a repo), or a GitHub issue URL.`
  );
}
