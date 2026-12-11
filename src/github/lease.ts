import { execFileSync } from "node:child_process";
import { z } from "zod";

export const GITHUB_ACTIONS_BOT_ID = 41898282;
const MARKER = "<!-- docket:state ";

/**
 * Sticky comment JSON payload managed exclusively by `github-actions[bot]`.
 */
export const LeaseStateSchema = z.object({
  v: z.literal(1),
  status: z.enum(["leased", "available", "pr_submitted"]),
  holder: z.string().nullable(),
  claimed_at: z.string().nullable().optional(),
  expires_at: z.string().nullable(),
  pr_number: z.number().int().nullable().optional(),
});

export type LeaseState = z.infer<typeof LeaseStateSchema>;

export interface GitHubComment {
  user?: { id?: number | null } | null;
  body?: string | null;
}

export interface IssueAndLease {
  title: string;
  body: string;
  labels: string[];
  state: LeaseState | null;
}

export interface GhClient {
  exec(args: string[], captureOutput?: boolean): string;
}

const defaultGhClient: GhClient = {
  exec(args: string[], captureOutput = true): string {
    if (captureOutput) {
      return execFileSync("gh", args, { encoding: "utf8" });
    }
    execFileSync("gh", args, { stdio: "pipe" });
    return "";
  },
};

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

/**
 * Returns the login of the currently authenticated `gh` CLI user.
 */
export function getAuthenticatedUser(gh: GhClient = defaultGhClient): string {
  return gh.exec(["api", "user", "--jq", ".login"]).trim();
}

/**
 * Fetches the default branch name for `<owner>/<repo>`.
 */
export function getDefaultBranch(
  owner: string,
  repo: string,
  gh: GhClient = defaultGhClient
): string {
  return gh.exec(["api", `repos/${owner}/${repo}`, "--jq", ".default_branch"]).trim();
}

/**
 * Extracts the latest valid `LeaseState` authored strictly by `github-actions[bot]`
 * (`user.id === 41898282`), ignoring any human-authored comments containing state markers.
 */
export function extractBotLeaseState(comments: GitHubComment[]): LeaseState | null {
  let state: LeaseState | null = null;
  for (const comment of comments) {
    if (
      comment?.user?.id === GITHUB_ACTIONS_BOT_ID &&
      typeof comment.body === "string" &&
      comment.body.includes(MARKER)
    ) {
      const raw = comment.body.split(MARKER)[1]?.split(" -->")[0];
      if (raw) {
        try {
          const parsed = LeaseStateSchema.safeParse(JSON.parse(raw));
          if (parsed.success) state = parsed.data;
        } catch {
          // Ignore malformed JSON inside bot comment
        }
      }
    }
  }
  return state;
}

/**
 * Fetches issue metadata, labels, and bot-verified lease state.
 */
export function fetchIssueAndLease(
  owner: string,
  repo: string,
  issueNumber: number,
  gh: GhClient = defaultGhClient
): IssueAndLease {
  const issue = JSON.parse(gh.exec(["api", `repos/${owner}/${repo}/issues/${issueNumber}`])) as {
    title?: unknown;
    body?: unknown;
    labels?: Array<{ name: string }>;
  };

  const comments = JSON.parse(
    gh.exec(["api", "--paginate", `repos/${owner}/${repo}/issues/${issueNumber}/comments`])
  ) as GitHubComment[];

  return {
    title: String(issue.title ?? ""),
    body: String(issue.body ?? ""),
    labels: (issue.labels ?? []).map((l) => l.name),
    state: extractBotLeaseState(comments),
  };
}

/**
 * Fast-fail pre-checks issue eligibility and lease availability, then posts `/claim`
 * and polls with stepped backoff until `github-actions[bot]` confirms the lease.
 */
export async function acquireLease(
  owner: string,
  repo: string,
  issueNumber: number,
  actor: string,
  options: {
    gh?: GhClient;
    sleep?: (ms: number) => Promise<void>;
    timeoutMs?: number;
  } = {}
): Promise<{ title: string; body: string; lease: LeaseState }> {
  const gh = options.gh ?? defaultGhClient;
  const sleep = options.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const timeoutMs = options.timeoutMs ?? 45_000;

  const initial = fetchIssueAndLease(owner, repo, issueNumber, gh);

  if (!initial.labels.includes("agent-ready")) {
    throw new Error(`Issue #${issueNumber} is not labeled 'agent-ready'.`);
  }

  if (initial.state?.status === "pr_submitted") {
    throw new Error(
      `Issue #${issueNumber} already has a verified PR (#${initial.state.pr_number}) awaiting review.`
    );
  }

  if (
    initial.state?.status === "leased" &&
    initial.state.holder &&
    initial.state.expires_at &&
    Date.parse(initial.state.expires_at) > Date.now()
  ) {
    if (initial.state.holder === actor) {
      return { title: initial.title, body: initial.body, lease: initial.state };
    }
    const mins = Math.ceil((Date.parse(initial.state.expires_at) - Date.now()) / 60_000);
    throw new Error(
      `Issue #${issueNumber} is leased to @${initial.state.holder} (${mins}m remaining).`
    );
  }

  gh.exec(
    ["issue", "comment", String(issueNumber), "--repo", `${owner}/${repo}`, "--body", "/claim"],
    false
  );

  const deadline = Date.now() + timeoutMs;
  let delay = 2000;

  while (Date.now() < deadline) {
    await sleep(delay);
    const current = fetchIssueAndLease(owner, repo, issueNumber, gh);
    const s = current.state;

    if (s?.status === "leased" && s.expires_at && Date.parse(s.expires_at) > Date.now()) {
      if (s.holder === actor) {
        return { title: current.title, body: current.body, lease: s };
      }
      throw new Error(`Lost lease race on #${issueNumber} to @${s.holder}.`);
    }
    delay = Math.min(delay + 1000, 5000);
  }

  throw new Error(`Timed out waiting for GitHub Actions lease confirmation on #${issueNumber}.`);
}

/**
 * Posts `/release` on the issue to relinquish an active lease.
 */
export function postReleaseComment(
  owner: string,
  repo: string,
  issueNumber: number,
  gh: GhClient = defaultGhClient
): void {
  gh.exec(
    ["issue", "comment", String(issueNumber), "--repo", `${owner}/${repo}`, "--body", "/release"],
    false
  );
}
