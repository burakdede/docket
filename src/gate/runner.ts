import { captureCandidate } from "../git/candidate.js";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { evaluateDiffPolicy, inspectGitDiff, type GateViolation } from "./diff.js";
import { loadGateConfig } from "./schema.js";

/**
 * Result of executing all deterministic diff policies and verification commands.
 */
export interface GateReport {
  passed: boolean;
  head_sha: string;
  base_ref: string;
  files_changed: number;
  lines_added: number;
  bytes_added: number;
  violations: GateViolation[];
  command_results: Array<{ command: string; exit_code: number; output: string }>;
}

const COMMAND_TIMEOUT_MS = 5 * 60_000;

function runCommands(commands: string[], commit: string, cwd?: string): GateReport["command_results"] {
  const root = mkdtempSync(join(tmpdir(), "docket-check-"));
  const home = join(root, "home");
  const checkout = join(root, "checkout");
  const env = { PATH: process.env.PATH, HOME: home, CI: "true", GIT_CONFIG_NOSYSTEM: "1" };
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, env, stdio: "pipe" });
  const results: GateReport["command_results"] = [];
  try {
    mkdirSync(home);
    git("init", "--quiet", checkout);
    git("-C", checkout, "fetch", "--no-tags", "--depth=1", resolve(cwd ?? "."), commit);
    git("-C", checkout, "checkout", "--detach", commit);

    for (const command of commands) {
      const result = spawnSync(command, {
        cwd: checkout,
        env,
        shell: true,
        encoding: "utf8",
        timeout: COMMAND_TIMEOUT_MS,
      });
      const output = [result.stdout, result.stderr, result.error?.message].filter(Boolean).join("\n").trim();
      results.push({ command, exit_code: result.status ?? 1, output: output.slice(-4000) });
      if (result.status !== 0) break;
    }
    return results;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

export function gateConfigAt(policyRef: string, source: string) {
  const policyPath = execFileSync("git", ["ls-tree", "--name-only", policyRef, "--", ".specify/gates.yml"], {
    cwd: source,
    encoding: "utf8",
  });
  return policyPath ? loadGateConfig({ fromGitRef: policyRef, cwd: source }) : null;
}

/** Bind policy and approved commands to one immutable tree, even if the source changes mid-run. */
export function runAllGates(options: {
  baseRef: string;
  trustBaseConfig: boolean;
  trustProject?: boolean;
  revision?: number;
  evidence?: string;
  cwd?: string;
  outputJsonPath?: string;
}) {
  const base = execFileSync("git", ["rev-parse", "--verify", "--end-of-options", `${options.baseRef}^{commit}`], {
    cwd: options.cwd,
    encoding: "utf8",
  }).trim();
  const source = execFileSync("git", ["rev-parse", "--show-toplevel"], {
    cwd: options.cwd,
    encoding: "utf8",
  }).trimEnd();
  const candidate = captureCandidate(source);
  const policyRef = options.trustBaseConfig ? base : candidate.commit;
  const config = gateConfigAt(policyRef, source);
  const entries = inspectGitDiff(base, source, candidate.commit);
  const violations = config ? evaluateDiffPolicy(entries, config) : [];
  const commands = config?.verification.commands ?? [];
  const commandResults = commands.length && !violations.length && options.trustProject
    ? runCommands(commands, candidate.commit, source)
    : [];
  const failed = commandResults.find((result) => result.exit_code !== 0);
  if (failed) {
    violations.push({
      rule: "verification_command_failed",
      message: `Command exited ${failed.exit_code}: ${failed.command}\n${failed.output.slice(-1500)}`,
    });
  }
  if (commands.length && !violations.length && !options.trustProject) {
    violations.push({ rule: "trust_required", message: "Review commands before using --trust-project." });
  }

  const report = {
    base_sha: base,
    candidate_tree: candidate.tree,
    candidate_commit: candidate.commit,
    revision: options.revision ?? null,
    policy_digest: createHash("sha256").update(JSON.stringify(config)).digest("hex"),
    paths: entries.map((entry) => entry.path),
    evidence: options.evidence ?? null,
    skipped_commands: commands.slice(commandResults.length),
    unchecked: [
      "test quality",
      "remote CI",
      ...(!config ? ["path scope"] : []),
      ...(!commands.length ? ["local tests not configured"] : []),
    ],
    passed: violations.length === 0,
    head_sha: candidate.head,
    base_ref: options.baseRef,
    files_changed: entries.length,
    lines_added: entries.reduce((sum, e) => sum + e.added, 0),
    bytes_added: entries.reduce((sum, e) => sum + e.addedBytes, 0),
    violations,
    command_results: commandResults,
  };

  if (options.outputJsonPath) {
    writeFileSync(options.outputJsonPath, JSON.stringify(report, null, 2), "utf8");
  }

  return report;
}
