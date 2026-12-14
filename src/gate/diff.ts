import { execFileSync } from "node:child_process";
import picomatch from "picomatch";
import type { GateConfig } from "./schema.js";

/**
 * Per-file diff metrics and git mode flags extracted from a base-to-candidate comparison.
 */
export interface DiffEntry {
  path: string;
  added: number;
  deleted: number;
  addedBytes: number;
  isBinary: boolean;
  isSymlink: boolean;
  isSubmodule: boolean;
}

/**
 * Structured policy or verification violation produced by the docket gate engine.
 */
export interface GateViolation {
  rule: string;
  message: string;
}

function countAddedBytes(patch: string): number {
  let total = 0;
  let inHunk = false;
  for (const line of patch.split("\n")) {
    if (line.startsWith("@@ ")) inHunk = true;
    if (inHunk && line.startsWith("+")) total += Buffer.byteLength(line.slice(1));
  }
  return total;
}

/** Compare both sides of a move independently so a rename cannot hide a protected path. */
export function inspectGitDiff(baseRef: string, cwd?: string, candidate = "HEAD"): DiffEntry[] {
  const git = (...args: string[]) =>
    execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      maxBuffer: 10 * 1024 * 1024,
    });

  const base = git("merge-base", "--", baseRef, candidate).trim();
  const diff = (format: string[], ...paths: string[]) =>
    git("diff", "--no-renames", "--no-color", "--no-ext-diff", "--no-textconv",
      ...format, base, candidate, "--", ...paths);

  const raw = diff(["--raw", "-z"]).split("\0");
  const modesByPath = new Map<string, string[]>();
  for (let i = 0; i < raw.length - 1; i += 2) {
    modesByPath.set(raw[i + 1]!, raw[i]!.slice(1).split(" ", 2));
  }

  return diff(["--numstat", "-z"]).split("\0").slice(0, -1).map((record) => {
    const [added, deleted, ...name] = record.split("\t");
    const path = name.join("\t");
    const modes = modesByPath.get(path)!;
    const isBinary = added === "-";
    const addedBytes = Number(added) > 0
      ? countAddedBytes(diff(["--unified=0"], `:(top,literal)${path}`))
      : 0;

    return {
      path,
      added: isBinary ? 0 : Number(added),
      deleted: isBinary ? 0 : Number(deleted),
      addedBytes,
      isBinary,
      isSymlink: modes.includes("120000"),
      isSubmodule: modes.includes("160000"),
    };
  });
}

/**
 * Evaluates extracted diff entries against deterministic `.specify/gates.yml` constraints.
 * `forbidden_paths` is evaluated before `allowed_paths` so protected files are always denied.
 */
export function evaluateDiffPolicy(entries: DiffEntry[], config: GateConfig): GateViolation[] {
  const violations: GateViolation[] = [];
  const { constraints, verification } = config;

  if (entries.length === 0) {
    return [{ rule: "empty_diff", message: "No changes detected against base branch." }];
  }

  if (entries.length > constraints.max_files_changed) {
    violations.push({
      rule: "max_files_changed",
      message: `Changed ${entries.length} files (limit: ${constraints.max_files_changed}).`,
    });
  }

  const totalLines = entries.reduce((sum, e) => sum + e.added, 0);
  if (totalLines > constraints.max_lines_added) {
    violations.push({
      rule: "max_lines_added",
      message: `Added ${totalLines} lines (limit: ${constraints.max_lines_added}).`,
    });
  }

  const totalBytes = entries.reduce((sum, e) => sum + e.addedBytes, 0);
  if (totalBytes > constraints.max_bytes_added) {
    violations.push({
      rule: "max_bytes_added",
      message: `Added ${totalBytes} bytes (limit: ${constraints.max_bytes_added}).`,
    });
  }

  const isAllowed = picomatch(constraints.allowed_paths, { dot: true });
  const isForbidden = picomatch(constraints.forbidden_paths, { dot: true });
  const isTest = picomatch(verification.test_patterns, { dot: true });

  let touchedTest = false;

  for (const entry of entries) {
    if (!constraints.allow_symlinks && entry.isSymlink) {
      violations.push({ rule: "allow_symlinks", message: `Symlink forbidden: ${entry.path}` });
    }
    if (!constraints.allow_submodules && entry.isSubmodule) {
      violations.push({ rule: "allow_submodules", message: `Submodule forbidden: ${entry.path}` });
    }
    if (!constraints.allow_binary_files && entry.isBinary) {
      violations.push({ rule: "allow_binary_files", message: `Binary file forbidden: ${entry.path}` });
    }
    if (isForbidden(entry.path)) {
      violations.push({ rule: "forbidden_paths", message: `Protected path modified: ${entry.path}` });
    } else if (!isAllowed(entry.path)) {
      violations.push({ rule: "allowed_paths", message: `Outside allowed_paths: ${entry.path}` });
    }

    if (isTest(entry.path)) {
      touchedTest = true;
    }
  }

  if (verification.require_tests_modified && !touchedTest) {
    violations.push({
      rule: "require_tests_modified",
      message: `No test file modified matching: ${verification.test_patterns.join(", ")}`,
    });
  }

  return violations;
}
