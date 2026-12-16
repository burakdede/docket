import picomatch from "picomatch";
import { parseDocument } from "yaml";
import { z } from "zod";

export const scopeName = z.string().regex(/^[a-zA-Z0-9_-]+$/);
const line = z.string().trim().min(1).regex(/^[^\r\n]+$/);
const glob = line.refine((value) => {
  if (value.startsWith("!") || value.startsWith("/") || value.split("/").includes("..")) return false;
  try {
    picomatch(value, { strictBrackets: true });
    return true;
  } catch {
    return false;
  }
}, "Expected a repository-relative glob");

const policy = z.strictObject({
  version: z.literal(1),
  self_claim_hours: z.int().min(24).max(336).default(72),
  max_self_claims_per_user: z.int().min(1).max(5).default(1),
  evidence_heading: line.default("Evidence"),
  scopes: z.record(scopeName, z.strictObject({
    allow: z.array(glob).min(1),
    deny: z.array(glob).default([]),
  })).default({}),
  agents: z.strictObject({
    exclude_labels: z.array(line).default([]),
  }).prefault({}),
  contributions: z.strictObject({
    description: z.enum(["standard", "human"]).default("standard"),
    ai_disclosure: z.enum(["project", "required"]).default("project"),
  }).prefault({}),
  checks: z.array(z.strictObject({ app_id: z.int().positive(), name: line })).default([]),
});

export type Policy = z.infer<typeof policy>;

export class PolicyError extends Error {}

/** An allowed assistance mode still requires a separate ownership decision. */
export function evaluateAccess(labels: readonly string[] | undefined, mode: "manual" | "agent",
  excluded: readonly string[]) {
  if (mode === "manual" || !excluded.length) return { allowed: true } as const;
  if (!labels) return { allowed: false, reason: "Cannot confirm issue labels. Check the issue and retry." } as const;
  const normalized = new Set(excluded.map(label => label.trim().toLowerCase()));
  if (labels.some(label => normalized.has(label.trim().toLowerCase()))) {
    return { allowed: false, reason: "This issue is reserved for manual work. Continue without an agent." } as const;
  }
  return { allowed: true } as const;
}

export function parsePolicy(source?: string): Policy {
  if (source === undefined) return policy.parse({ version: 1 });
  let input: unknown;
  try {
    const doc = parseDocument(source, { uniqueKeys: true });
    if (doc.errors.length || doc.warnings.length) throw new Error();
    input = doc.toJS({ maxAliasCount: 0 });
  } catch {
    throw new PolicyError("Fix YAML syntax, duplicate keys or aliases in .github/docket.yml and retry.");
  }
  const result = policy.safeParse(input);
  if (!result.success) {
    const issue = result.error.issues[0]!;
    const field = issue.path.filter(key => typeof key === "string" && /^[a-z_]+$/.test(key)).join(".");
    const hint = issue.code === "unrecognized_keys" ? "Remove unknown keys" : "Check the value";
    throw new PolicyError(`${hint} in .github/docket.yml${field ? " under " + field : ""}. Use the v1 settings and retry.`);
  }
  return result.data;
}

/** A previous snapshot can explain a suspended decision but cannot authorize a transition. */
export function refreshPolicy(source: string | undefined, previous?: Policy) {
  try {
    return { valid: true as const, policy: parsePolicy(source) };
  } catch (error) {
    if (!(error instanceof PolicyError)) throw error;
    return { valid: false as const, display: previous, reason: error.message };
  }
}
