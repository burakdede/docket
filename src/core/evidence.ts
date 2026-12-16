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
  const text = blockText(node).trim();
  return text && !placeholder.test(text) ? [text] : [];
}

/** Extract contributor statements only. No observation here can establish independent success. */
export function readEvidence(body: string, heading = "Evidence") {
  const blocks = section(body, heading)?.blocks ?? [];
  const reports = blocks.flatMap(observations);
  const limitations = reports.filter((text) =>
    /\b(?:cannot|can't|could not|unable to|impossible to) (?:reproduce|run|test)|^limitation:/i.test(text)
  );
  return { reports, limitations };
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
