import { createHash } from "node:crypto";
import { scopeName, type Policy } from "./policy.js";

type Open = { kind: "open"; mode: "select" | "self"; scope: string | null; fields: string[] };
export type Command =
  | Open
  | { kind: "assign"; login: string }
  | { kind: "primary"; number: number }
  | { kind: "release"; reason: string | null }
  | { kind: "claim" | "renew" | "pause" | "resume" | "withdraw" | "accept" | "ready" };

/** Parse intent only. Actor identity and current permissions must be checked before applying it. */
export function parseCommand(action: string, actorType: string, body: string): Command | undefined {
  if (action !== "created" || actorType !== "User") return;
  const [first, ...fields] = body.split(/\r?\n/);
  const [prefix, kind, ...args] = first!.trimEnd().split(/[ \t]+/);
  if (prefix !== "/docket") return;

  switch (kind) {
    case "open": {
      let mode: Open["mode"] = "select";
      let scope: string | null = null;
      for (const arg of args) {
        if (arg === "self" && mode === "select") mode = "self";
        else if (arg.startsWith("scope=") && !scope && scopeName.safeParse(arg.slice(6)).success) {
          scope = arg.slice(6);
        } else return;
      }
      return { kind, mode, scope, fields };
    }
    case "assign":
      if (args.length === 1 && /^@[a-zA-Z0-9-]+$/.test(args[0]!)) return { kind, login: args[0]!.slice(1) };
      return;
    case "primary": {
      const number = Number(args[0]?.slice(1));
      if (args.length === 1 && /^#[1-9]\d*$/.test(args[0]!) && Number.isSafeInteger(number)) {
        return { kind, number };
      }
      return;
    }
    case "release":
      return { kind, reason: args.join(" ") || null };
    case "claim":
    case "renew":
    case "pause":
    case "resume":
    case "withdraw":
    case "accept":
    case "ready":
      if (!args.length) return { kind };
  }
}

export function buildBrief(
  command: Open,
  issue: { title: string; body: string | null },
  policy: Policy,
) {
  const scope = command.scope;
  if (scope && !Object.hasOwn(policy.scopes, scope)) throw new Error("Unknown scope");
  const fields = new Map<string, string>();
  const acceptance: string[] = [];
  const exclude: string[] = [];
  for (const line of command.fields) {
    if (!line.trim()) continue;
    const match = /^(Goal|Accept|Exclude|Evidence|Review):\s*(.+)$/.exec(line);
    if (!match || !match[2]!.trim()) throw new Error("Expected a nonempty brief field");
    const key = match[1]!;
    if (fields.has(key)) throw new Error(`Duplicate ${key}`);
    if (key === "Accept") acceptance.push(match[2]!.trim());
    else if (key === "Exclude") exclude.push(match[2]!.trim());
    else fields.set(key, match[2]!.trim());
  }

  const goal = fields.get("Goal");
  if (!goal && !issue.body?.trim()) throw new Error("Provide a goal for an empty issue");
  const brief = {
    mode: command.mode,
    scope,
    source: goal ? "comment" : "issue",
    goal: goal ?? `${issue.title}\n\n${issue.body}`,
    ...(acceptance.length && { acceptance }),
    exclude,
    evidence: fields.get("Evidence") ?? "Show the behavior before and after the change.",
    review: fields.get("Review") ?? null,
  };
  // Omit default additions so upgrades preserve existing invitation hashes.
  const { agents, contributions, ...original } = policy;
  const selected = {
    ...original, scopes: scope ? { [scope]: policy.scopes[scope] } : {},
    ...(agents.exclude_labels.length && { agents }),
    ...((contributions.description === "human" || contributions.ai_disclosure === "required") && { contributions }),
  };
  const digest = createHash("sha256").update(JSON.stringify([brief, selected])).digest("hex");
  return { ...brief, digest };
}
