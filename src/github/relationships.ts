import { execFileSync } from "node:child_process";
import { z } from "zod";

const repo = z.string().regex(/^[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+$/);
const number = z.int().positive();
const item = z.object({ number, repository: z.object({ nameWithOwner: repo }) });
const pageInfo = z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() });
const fields = "number repository { nameWithOwner }";
const connections = {
  threads: `reviewThreads(first:100, after:$cursor) {
    nodes { isResolved path comments(last:1) { nodes { body url } } }`,
  closing: `closingIssuesReferences(first:100, after:$cursor) { nodes { ${fields} }`,
  previous: `timelineItems(first:100, after:$cursor, itemTypes:[DISCONNECTED_EVENT]) {
    nodes { ... on DisconnectedEvent { subject { ... on Issue { ${fields} } } source { ... on Issue { ${fields} } } } }`,
  related: `closedByPullRequestsReferences(first:100, after:$cursor, includeClosedPrs:true) { nodes { ${fields} }`,
  available: `issues(first:100, after:$cursor, states:[OPEN], labels:["docket:available"]) { nodes { ${fields} }`,
  managed: `issues(first:100, after:$cursor, states:[OPEN],
    labels:["docket:ask","docket:available","docket:owned","docket:paused","docket:attention"]) { nodes { ${fields} }`,
};

function graphql(args: string[]): unknown {
  const output = execFileSync("gh", ["api", "graphql", "--hostname", "github.com", ...args], {
    encoding: "utf8", stdio: "pipe", maxBuffer: 8 * 1024 * 1024,
  });
  return JSON.parse(output);
}

/** Partial pages and foreign references must never silently become local ownership. */
export function relationships(repository: string, read = graphql) {
  const [owner, name] = repo.parse(repository).split("/");
  function pages(kind: keyof typeof connections, id?: number) {
    const target = kind === "related" ? "issue" : "pullRequest";
    const selection = `page: ${connections[kind]} pageInfo { hasNextPage endCursor } }`;
    const query = `query($owner:String!, $name:String!, $cursor:String) {
      repository(owner:$owner, name:$name) {
        ${id === undefined ? selection : `target: ${target}(number:${number.parse(id)}) { ${selection} }`}
      }
    }`;
    const nodes: unknown[] = [];
    const cursors = new Set<string>();
    const args = ["-f", `query=${query}`, "-f", `owner=${owner}`, "-f", `name=${name}`];
    const page = z.object({ nodes: z.array(z.unknown()), pageInfo });
    const schema = z.object({
      errors: z.never().optional(),
      data: z.object({ repository: z.union([z.object({ page }), z.object({ target: z.object({ page }) })]) }),
    });
    let cursor = "";
    do {
      const result = schema.parse(read(cursor ? [...args, "-f", `cursor=${cursor}`] : args));
      const data = result.data.repository;
      const current = "target" in data ? data.target.page : data.page;
      nodes.push(...current.nodes);
      if (!current.pageInfo.hasNextPage) break;
      cursor = current.pageInfo.endCursor ?? "";
      if (!cursor || cursors.has(cursor)) throw new Error("Incomplete relationship page");
      cursors.add(cursor);
    } while (cursor);
    return nodes;
  }

  function local(items: unknown[]) {
    return z.array(item).parse(items)
      .filter((entry) => entry.repository.nameWithOwner.toLowerCase() === repository.toLowerCase())
      .map((entry) => entry.number);
  }

  return {
    openThreads(pr: number) {
      const thread = z.object({
        isResolved: z.boolean(), path: z.string(),
        comments: z.object({ nodes: z.array(z.object({ body: z.string(), url: z.url() })) }),
      });
      return z.array(thread).parse(pages("threads", pr)).filter(item => !item.isResolved);
    },
    managedIssues: (filter?: "available") => local(pages(filter ?? "managed")),
    relatedPulls: (issue: number) => local(pages("related", issue)),
    closingIssues: (pr: number) => z.array(item).parse(pages("closing", pr)),
    linkedIssues(pr: number) {
      const previous = z.array(z.object({ subject: z.object({}).passthrough(), source: z.object({}).passthrough() }))
        .parse(pages("previous", pr)).flatMap(({ subject, source }) => [subject, source])
        .filter((entry) => "number" in entry);
      return local([...pages("closing", pr), ...previous]);
    },
  };
}
