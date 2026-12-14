import { execFileSync } from "node:child_process";
import { z } from "zod";

const query = `query($owner:String!, $name:String!, $first:Int!, $after:String) {
  repository(owner:$owner, name:$name) {
    isPrivate
    pullRequests(first:$first, after:$after, orderBy:{field:CREATED_AT,direction:DESC}) {
      pageInfo { hasNextPage endCursor }
      nodes {
        url author { login } isDraft state createdAt updatedAt statusCheckRollup { state }
        closingIssuesReferences(first:10) {
          totalCount
          nodes { url repository { nameWithOwner } assignees(first:10) { totalCount nodes { login } } }
        }
      }
    }
  }
}`;

const actor = z.object({ login: z.string() });
const issue = z.object({
  url: z.url(),
  repository: z.object({ nameWithOwner: z.string() }),
  assignees: z.object({ totalCount: z.number(), nodes: z.array(actor) }),
});
const pull = z.object({
  url: z.url(),
  author: actor.nullable(),
  isDraft: z.boolean(),
  state: z.enum(["OPEN", "CLOSED", "MERGED"]),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  statusCheckRollup: z.object({ state: z.string() }).nullable(),
  closingIssuesReferences: z.object({ totalCount: z.number(), nodes: z.array(issue) }).nullable(),
});
const response = z.object({
  data: z.object({
    repository: z.object({
      isPrivate: z.literal(false),
      pullRequests: z.object({
        pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() }),
        nodes: z.array(pull),
      }),
    }),
  }),
  errors: z.never().optional(),
});

function readPage(args: string[]): unknown {
  const output = execFileSync("gh", args, { encoding: "utf8", stdio: "pipe" });
  return JSON.parse(output);
}

/** Current assignments are leads for inspection. They cannot establish past permission. */
export function preview(repository: string, limit = 50, read = readPage) {
  const [owner, name] = repository.split("/");
  const pulls: z.infer<typeof pull>[] = [];
  let cursor: string | null = null;
  while (pulls.length < limit) {
    const args = [
      "api", "graphql", "--hostname", "github.com", "-f", `query=${query}`,
      "-f", `owner=${owner}`, "-f", `name=${name}`, "-F", `first=${Math.min(50, limit - pulls.length)}`,
    ];
    if (cursor) args.push("-f", `after=${cursor}`);
    const { nodes, pageInfo } = response.parse(read(args)).data.repository.pullRequests;
    pulls.push(...nodes);
    if (!pageInfo.hasNextPage) break;
    if (!nodes.length || !pageInfo.endCursor || cursor === pageInfo.endCursor) {
      throw new Error("Incomplete GitHub page");
    }
    cursor = pageInfo.endCursor;
  }

  const authors = new Map<string, Set<string>>();
  const gaps: string[] = [];
  const differentAssignees: string[] = [];
  let linked = 0;
  for (const pr of pulls) {
    const links = pr.closingIssuesReferences;
    const local = links?.nodes.filter((item) =>
      item.repository.nameWithOwner.toLowerCase() === repository.toLowerCase()
    ) ?? [];
    if (!pr.author || !links || links.totalCount !== links.nodes.length ||
        local.some(({ assignees }) => assignees.nodes.length !== assignees.totalCount)) {
      gaps.push(pr.url);
      continue;
    }
    if (local.length) linked++;
    const login = pr.author.login.toLowerCase();
    for (const item of local) {
      if (pr.state === "OPEN") {
        const people = authors.get(item.url) ?? new Set<string>();
        people.add(login);
        authors.set(item.url, people);
      }
      const assigned = item.assignees.nodes;
      if (assigned.length && !assigned.some((user) => user.login.toLowerCase() === login)) {
        differentAssignees.push(pr.url);
      }
    }
  }
  const competing = [...authors].filter(([, people]) => people.size > 1).map(([url]) => url);
  return { repository, pulls, linked, competing, differentAssignees: [...new Set(differentAssignees)], gaps };
}

export function formatPreview(report: ReturnType<typeof preview>): string {
  const { repository, pulls, linked, competing, differentAssignees, gaps } = report;
  return [
    `${repository} · PRs examined  ${pulls.length} · Linked to issues here  ${linked}`,
    `Issues with open PRs from different authors  ${competing.length}`, ...competing,
    `PRs with a different current assignee  ${differentAssignees.length}`, ...differentAssignees,
    `Unclassified PRs  ${gaps.length}`, ...gaps,
    competing.length || differentAssignees.length
      ? "Review these links. Current assignments cannot establish past permission."
      : "No conflicts surfaced in the classified sample.",
  ].join("\n");
}
