import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { stringify } from "yaml";
import { loadGateConfig } from "../gate/schema.js";
import { parsePolicy } from "../core/policy.js";

export function migrationPreview(cwd: string) {
  const local = join(cwd, ".specify");
  const path = join(local, "gates.yml");
  if (!lstatSync(local, { throwIfNoEntry: false })?.isDirectory() ||
      !lstatSync(path, { throwIfNoEntry: false })?.isFile()) return;
  const { allowed_paths, forbidden_paths } = loadGateConfig({ cwd }).constraints;
  const candidate = stringify({ version: 1, scopes: { imported: { allow: allowed_paths, deny: forbidden_paths } } });
  parsePolicy(candidate);
  return candidate;
}

const pin = "6f08dacb80fa70a8c615a92b150558a682908a52";

export function installWorkflows(cwd: string, templates: string, dryRun: boolean) {
  const folder = join(cwd, ".github/workflows");
  for (const dir of [join(cwd, ".github"), folder]) {
    const stat = lstatSync(dir, { throwIfNoEntry: false });
    if (stat && !stat.isDirectory()) throw new Error("Expected a real workflow directory");
  }
  const blocked: string[] = [];
  for (const file of existsSync(folder) ? readdirSync(folder) : []) {
    if (!/\.ya?ml$/i.test(file)) continue;
    const path = join(folder, file);
    if (!lstatSync(path).isFile() || /^docket-(lease|verify|label)\.ya?ml$/.test(file) ||
        /^name:\s*["']?docket-(lease|verify|label)\b/m.test(readFileSync(path, "utf8"))) blocked.push(file);
  }
  const pending = new Map<string, string>();
  for (const file of ["docket_signal.yml", "docket.yml"]) {
    const content = readFileSync(join(templates, file), "utf8").replaceAll("DOCKET_SHA", pin);
    const path = join(folder, file);
    if (!existsSync(path)) pending.set(file, content);
    else if (!blocked.includes(file) && readFileSync(path, "utf8") !== content) blocked.push(file);
  }
  if (!dryRun) {
    if (blocked.length) throw new Error("Resolve conflicting workflows first: " + blocked.join(", "));
    mkdirSync(folder, { recursive: true });
    for (const [file, content] of pending) writeFileSync(join(folder, file), content, { flag: "wx" });
  }
  return { blocked, copiedWorkflows: [...pending.keys()] };
}
