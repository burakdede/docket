import { execFileSync } from "node:child_process";
import picomatch from "picomatch";
import type { GateConfig } from "./schema.js";

/**
 * Per-file diff metrics and git mode flags extracted from a base-to-HEAD comparison.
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

/**
 * Inspects `baseRef...candidate` without rename detection (`--no-renames`) and collects
 * line counts, UTF-8 added byte counts, binary markers, and file modes (`120000` / `160000`).
 */
export function inspectGitDiff(baseRef: string, cwd?: string, candidate = "HEAD"): DiffEntry[] {
  const numstatOut = execFileSync(
    "git",
    ["diff", "--numstat", "--no-renames", `${baseRef}...${candidate}`],
    { cwd, encoding: "utf8" }
  ).trim();

  if (!numstatOut) return [];

  const rawOut = execFileSync(
    "git",
    ["diff", "--raw", "--no-renames", `${baseRef}...${candidate}`],
    { cwd, encoding: "utf8" }
  ).trim();

  const modesByPath = new Map<string, string>();
  for (const line of rawOut.split("\n")) {
    const [meta, ...pathParts] = line.split("\t");
    const newMode = meta?.split(" ")[1] ?? "";
    modesByPath.set(pathParts.join("\t"), newMode);
  }

  const patchOut = execFileSync(
    "git",
    ["diff", "--unified=0", "--no-renames", "--no-color", `${baseRef}...${candidate}`],
    { cwd, encoding: "utf8", maxBuffer: 10 * 1024 * 1024 }
  );

  let currentPath = "";
  const addedBytesByPath = new Map<string, number>();
  for (const line of patchOut.split("\n")) {
    if (line.startsWith("+++ b/")) {
      currentPath = line.slice(6);
    } else if (line.startsWith("+") && !line.startsWith("+++")) {
      const prev = addedBytesByPath.get(currentPath) ?? 0;
      addedBytesByPath.set(currentPath, prev + Buffer.byteLength(line.slice(1), "utf8"));
    }
  }

  return numstatOut.split("\n").map((line) => {
    const [addedStr, deletedStr, ...pathParts] = line.split("\t");
    const path = pathParts.join("\t");
    const isBinary = addedStr === "-" || deletedStr === "-";
    const mode = modesByPath.get(path) ?? "";

    return {
      path,
      added: isBinary ? 0 : Number.parseInt(addedStr ?? "0", 10),
      deleted: isBinary ? 0 : Number.parseInt(deletedStr ?? "0", 10),
      addedBytes: addedBytesByPath.get(path) ?? 0,
      isBinary,
      isSymlink: mode === "120000",
      isSubmodule: mode === "160000",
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
