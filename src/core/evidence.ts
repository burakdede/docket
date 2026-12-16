import type { Nodes } from "mdast";
import { toString } from "mdast-util-to-string";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

const markdown = unified().use(remarkParse).use(remarkGfm);
const placeholder = /^(?:tbd|todo|(?:all\s+)?tests\s+pass(?:ed)?|n\/?a|none|pending|fill (?:this )?in|insert (?:evidence|results) here|\[.*?\]|[.\s…-]+)[.!]?$/i;

function section(body: string, heading: string) {
  const blocks = markdown.parse(body).children;
  const matches = blocks.filter((node) =>
    node.type === "heading" && toString(node, { includeHtml: false }).trim().toLowerCase() === heading.toLowerCase()
  );
  if (matches.length > 1) throw new Error(`Choose one ${heading} section`);
  const start = matches[0];
  if (!start || start.type !== "heading") return;
  const rest = blocks.slice(blocks.indexOf(start) + 1);
  const end = rest.findIndex((node) => node.type === "heading" && node.depth <= start.depth);
  return { offset: start.position!.end.offset!, blocks: end === -1 ? rest : rest.slice(0, end) };
}

function blockText(node: Nodes): string {
  if (node.type === "html" || node.type === "heading" || node.type === "blockquote" ||
      node.type === "delete" || node.type === "definition") return "";
  if ("children" in node) return node.children.map(blockText).join(node.type === "paragraph" ? "" : " ");
  return toString(node, { includeHtml: false });
}

function observations(node: Nodes): string[] {
  if (node.type === "listItem" && node.checked === false) return [];
  if (node.type === "list" || node.type === "listItem") return node.children.flatMap(observations);
  return blockText(node).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
}

const executionNote = /^(?:No local verification commands ran\.|Local verification commands passed: \d+)$/i;

function assess(blocks: Nodes[]) {
  const reports: string[] = [];
  const limitations: string[] = [];
  const executionNotes: string[] = [];
  for (const line of blocks.flatMap(observations)) {
    const text = line.replace(/^Agent observation\s*—\s*/i, "");
    const raw = text.replace(/^Limitation:\s*/i, "").trim();
    if (!raw || placeholder.test(raw)) continue;
    if (executionNote.test(raw)) {
      executionNotes.push(raw);
      continue;
    }
    reports.push(line);
    if (raw !== text || /\b(?:cannot|can't|could not|unable to|impossible to) (?:reproduce|run|test)/i.test(raw)) {
      limitations.push(line);
    }
  }
  return { reports, limitations, executionNotes };
}

/** Assess each answer before adding provenance or escaping Markdown for the draft. */
export function agentStatements(answers: string[]) {
  return answers.flatMap(answer => assess(markdown.parse(answer).children).reports);
}

/** Extract contributor statements only. No observation here can establish independent success. */
export function readEvidence(body: string, heading = "Evidence") {
  return assess(section(body, heading)?.blocks ?? []);
}

/** Insert by source offset so existing checkboxes, sign-off and disclosure stay byte-for-byte intact. */
export function addEvidence(body: string, text: string, heading = "Evidence"): string {
  if (!text.trim() || readEvidence(body, heading).reports.length) return body;
  const existing = section(body, heading);
  const newline = body.includes("\r\n") ? "\r\n" : "\n";
  const gap = newline.repeat(2);
  if (!existing) return `${body}${body ? gap : ""}## ${heading}${gap}${text}${newline}`;
  return body.slice(0, existing.offset) + gap + text + newline + body.slice(existing.offset);
}

const closing = /\b(?:close[sd]?|fix(?:es|ed)?|resolve[sd]?):?\s+(?:([\w.-]+\/[\w.-]+))?#(\d+)\b/gi;

/** Compare prose outside the evidence section without treating examples as closing instructions. */
export function inspectBody(body: string, heading: string) {
  const evidence = section(body, heading);
  const end = evidence?.blocks.at(-1)?.position?.end.offset;
  const prose: string[] = [];
  const targets: string[] = [];
  function visit(node: Nodes) {
    if (node.type === "blockquote" || node.type === "code" || node.type === "html" ||
        node.type === "delete" || node.type === "heading" || node.type === "inlineCode") return;
    if (node.type === "text") {
      for (const match of node.value.matchAll(closing)) {
        targets.push((match[1]?.toLowerCase() ?? "") + "#" + match[2]);
      }
      const offset = node.position!.start.offset!;
      if (!evidence || !end || offset < evidence.offset || offset >= end) {
        const text = node.value.replace(closing, "").trim();
        if (text && !placeholder.test(text)) prose.push(text);
      }
    }
    if ("children" in node) node.children.forEach(visit);
  }
  visit(markdown.parse(body));
  return { targets, prose, evidence: evidence && end ? body.slice(evidence.offset, end).trim() : "" };
}
