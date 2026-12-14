import { captureCandidate } from "../git/candidate.js";
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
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

/**
 * Runs diff policy checks and (if clean) sequentially executes `.specify/gates.yml`
 * verification commands against `baseRef`.
 */
export function runAllGates(options: {
  baseRef: string;
  trustBaseConfig: boolean;
  cwd?: string;
  outputJsonPath?: string;
}): GateReport {
  const config = loadGateConfig({
    fromGitRef: options.trustBaseConfig ? options.baseRef : undefined,
    cwd: options.cwd,
  });

  const candidate = captureCandidate(options.cwd);
  const entries = inspectGitDiff(options.baseRef, options.cwd, candidate.commit);
  const violations = evaluateDiffPolicy(entries, config);
  const commandResults: GateReport["command_results"] = [];

  if (violations.length === 0) {
    for (const cmd of config.verification.commands) {
      const res = spawnSync(cmd, {
        cwd: options.cwd,
        shell: true,
        encoding: "utf8",
        timeout: COMMAND_TIMEOUT_MS,
        env: { ...process.env, CI: "true" },
      });

      const combined = `${res.stdout ?? ""}\n${res.stderr ?? ""}`.trim();
      const exitCode = res.status ?? 1;

      commandResults.push({
        command: cmd,
        exit_code: exitCode,
        output: combined.slice(-4000),
      });

      if (exitCode !== 0) {
        violations.push({
          rule: "verification_command_failed",
          message: `Command exited ${exitCode}: ${cmd}\n${combined.slice(-1500)}`,
        });
        break;
      }
    }
  }

  const report: GateReport = {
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
