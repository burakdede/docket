import picomatch from "picomatch";
import type { Policy } from "./policy.js";

export interface ChangedFile {
  filename: string;
  previous_filename?: string;
  status: string;
}

export function inspectScope(
  files: ChangedFile[],
  expectedCount: number,
  complete: boolean,
  scope?: Policy["scopes"][string],
) {
  const paths = new Set<string>();
  const current = new Set<string>();
  let incomplete = !complete || expectedCount > 3000 || files.length !== expectedCount;
  for (const file of files) {
    if (!file.filename || current.has(file.filename)) incomplete = true;
    if (file.status === "renamed" && !file.previous_filename) incomplete = true;
    current.add(file.filename);
    if (file.previous_filename) paths.add(file.previous_filename);
    paths.add(file.filename);
  }
  if (incomplete) return { state: "attention" as const, paths: [...paths] };
  if (!scope) return { state: "unscoped" as const, paths: [...paths] };
  const allowed = picomatch(scope.allow, { dot: true, nonegate: true });
  const denied = picomatch(scope.deny, { dot: true, nonegate: true });
  const outside = [...paths].filter((path) => denied(path) || !allowed(path));
  return { state: outside.length ? "outside" as const : "inside" as const, paths: [...paths], outside };
}
