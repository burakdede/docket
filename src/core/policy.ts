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
  checks: z.array(z.strictObject({ app_id: z.int().positive(), name: line })).default([]),
});

export type Policy = z.infer<typeof policy>;

export function parsePolicy(source?: string): Policy {
  if (source === undefined) return policy.parse({ version: 1 });
  const doc = parseDocument(source, { uniqueKeys: true });
  const error = doc.errors[0] ?? doc.warnings[0];
  if (error) throw error;
  return policy.parse(doc.toJS({ maxAliasCount: 0 }));
}

/** A previous snapshot can explain a suspended decision but cannot authorize a transition. */
export function refreshPolicy(source: string | undefined, previous?: Policy) {
  try {
    return { valid: true as const, policy: parsePolicy(source) };
  } catch {
    return { valid: false as const, display: previous, reason: "Invalid .github/docket.yml" };
  }
}
