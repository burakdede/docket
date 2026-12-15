import { stripVTControlCharacters } from "node:util";
import type { Issue, NextAction } from "../core/decision.js";
import { ui } from "./terminal.js";

const states = {
  available: "Available", ask: "Awaiting selection", owned: "In progress", bound: "PR linked",
  paused: "Paused", retired: "Closed", attention: "Needs attention", changed: "Brief changed",
};

function clean(value: string) {
  return stripVTControlCharacters(value).replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g, "");
}

function field(label: string, value: string, width: number) {
  const prefix = width >= 56 ? 14 : 4;
  const lines: string[] = [];
  for (const paragraph of clean(value).split("\n")) {
    let line = "";
    for (const word of paragraph.trim().split(/\s+/)) {
      if (line && line.length + word.length + 1 > width - prefix) {
        lines.push(line);
        line = "";
      }
      line += (line ? " " : "") + word;
    }
    lines.push(line);
  }
  const start = "  " + ui.cyan(label);
  return start + (prefix === 4 ? "\n    " : " ".repeat(prefix - 2 - label.length)) +
    lines.join("\n" + " ".repeat(prefix));
}

export function terminalIssue(repository: string, issue: Issue, action: NextAction, width = process.stdout.columns || 80) {
  const target = repository + "#" + issue.issue;
  const next = {
    ASK: issue.state === "available" ? "Comment /docket claim and wait for confirmation." : "Propose an approach and wait for assignment.",
    START: "docket grab " + target,
    RESUME: "docket resume " + target,
    OTHER: "Coordinate with the owner before starting.",
    STOP: "Wait for confirmation before editing.",
  };
  const status = issue.state === "available" ? ui.green("Available") : ui.bold(states[issue.state]);
  return [
    "  " + ui.bold(target) + "  " + status + "  " + ui.dim("revision " + issue.revision),
    issue.holder_login && field("Owner", "@" + issue.holder_login + (issue.primary_pr ? "  ·  PR #" + issue.primary_pr : ""), width),
    issue.expires_at && field("Expires", issue.expires_at, width),
    issue.related_prs.length && field("Related", issue.related_prs.map(number => "#" + number).join(", "), width),
    field("Goal", issue.goal, width),
    ...(issue.acceptance ?? []).map(item => field("Accept", item, width)),
    ...issue.exclude.map(item => field("Exclude", item, width)),
    issue.scope && field("Scope", issue.scope, width),
    field("Evidence", issue.evidence, width),
    issue.review && field("Review", issue.review, width),
    action === "STOP" && field("Reason", issue.reason, width),
    "\n" + field("Next", next[action], width),
    "  " + ui.dim("Checked " + issue.observed_at.slice(0, 16).replace("T", " ") + " UTC"),
  ].filter(Boolean).join("\n");
}

export function terminalList(repository: string, issues: Issue[]) {
  const count = issues.length + (issues.length === 1 ? " invitation" : " invitations");
  const lines = ["  " + ui.bold(repository) + "  " + ui.dim(count)];
  for (const issue of issues) {
    const status = issue.state === "available" ? ui.green("Available") : states[issue.state];
    const mode = issue.mode === "self" ? "Self-service" : "Maintainer selection";
    const details = [status, mode, ...(issue.labels ?? []).map(clean)];
    if (issue.holder_login) details.push("@" + clean(issue.holder_login));
    lines.push("  " + ui.cyan("#" + issue.issue) + "  " + ui.bold(clean(issue.goal.split("\n")[0]!)) +
      "\n       " + details.join("  ·  "));
  }
  return lines.join("\n\n");
}
