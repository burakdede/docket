import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { isMap, isSeq, parseDocument, stringify } from "yaml";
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

const pin = "a64da250fb0575347f7d3c7713d6ef61499cab10";

const signal = "Docket PR signal";

function workflow(source: string) {
  const doc = parseDocument(source);
  if (doc.errors.length) return;
  const name = doc.get("name");
  if (typeof name !== "string" || !name.trim() || /[\p{Cc}\p{Cf}]|\$\{\{/u.test(name)) return;
  const on = doc.get("on");
  const pr = on === "pull_request" || (isMap(on) && on.has("pull_request")) ||
    (isSeq(on) && on.items.some((_, i) => on.get(i) === "pull_request"));
  return { name, pr, triggers: doc.getIn(["on", "workflow_run", "workflows"]) };
}

export function installWorkflows(cwd: string, templates: string, dryRun: boolean, requested: string[] = []) {
  const folder = join(cwd, ".github/workflows");
  for (const dir of [join(cwd, ".github"), folder]) {
    const stat = lstatSync(dir, { throwIfNoEntry: false });
    if (stat && !stat.isDirectory()) throw new Error("Expected a real workflow directory");
  }
  const blocked: string[] = [];
  const names = new Map<string, boolean>();
  const installed: string[] = [];
  for (const file of existsSync(folder) ? readdirSync(folder) : []) {
    if (!/\.ya?ml$/i.test(file)) continue;
    const path = join(folder, file);
    if (!lstatSync(path).isFile()) {
      blocked.push(file);
      continue;
    }
    const source = readFileSync(path, "utf8");
    if (/^docket-(lease|verify|label)\.ya?ml$/.test(file) ||
        /^name:\s*["']?docket-(lease|verify|label)\b/m.test(source)) blocked.push(file);
    const info = workflow(source);
    if (!info) continue;
    if (file === "docket.yml" && isSeq(info.triggers)) {
      for (let i = 0; i < info.triggers.items.length; i++) {
        const name = info.triggers.get(i);
        if (typeof name === "string" && name !== signal) installed.push(name);
      }
    }
    names.set(info.name, !names.has(info.name) && info.pr && !/^docket(?: pr signal)?$/i.test(info.name));
  }
  const available = [...names.keys()].filter(name => names.get(name)).sort();
  const selected = [...new Set(requested.length ? requested : installed)];
  if (selected.some(name => !available.includes(name))) {
    throw new Error("Choose unique named pull_request workflows. Check renamed or missing triggers in .github/workflows/docket.yml.");
  }
  const triggers = [signal, ...selected];
  const policy = join(cwd, ".github/docket.yml");
  const stat = lstatSync(policy, { throwIfNoEntry: false });
  if (stat && !stat.isFile()) throw new Error("Expected a regular .github/docket.yml file");
  const checks = stat ? parsePolicy(readFileSync(policy, "utf8")).checks : [];
  const pending = new Map<string, string>();
  for (const file of ["docket_signal.yml", "docket.yml"]) {
    let content = readFileSync(join(templates, file), "utf8").replaceAll("DOCKET_SHA", pin);
    if (file === "docket.yml" && selected.length) {
      content = content.replace("[Docket PR signal]", () => JSON.stringify(triggers));
    }
    const path = join(folder, file);
    if (!existsSync(path)) pending.set(file, content);
    else if (!blocked.includes(file) && readFileSync(path, "utf8") !== content) blocked.push(file);
  }
  if (!dryRun) {
    if (blocked.length) throw new Error("Resolve conflicting workflows first: " + blocked.join(", "));
    mkdirSync(folder, { recursive: true });
    for (const [file, content] of pending) writeFileSync(join(folder, file), content, { flag: "wx" });
  }
  return { blocked, available, triggers, checks, copiedWorkflows: [...pending.keys()] };
}
