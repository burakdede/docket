import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod";

/**
 * Canonical v1 `.specify/gates.yml` schema defining lease governance,
 * AI disclosure, setup, verification commands, and deterministic diff limits.
 */
export const GateConfigSchema = z.object({
  version: z.literal(1),
  lease: z
    .object({
      duration_minutes: z.number().int().min(15).max(480).default(120),
      enforce_on_labeled_issues: z.boolean().default(true),
      auto_close_unleased_prs: z.boolean().default(false),
    })
    .default({
      duration_minutes: 120,
      enforce_on_labeled_issues: true,
      auto_close_unleased_prs: false,
    }),
  disclosure: z
    .object({
      append_trailer: z.boolean().default(true),
    })
    .default({ append_trailer: true }),
  setup: z
    .object({
      install_command: z.string().min(1).default("npm ci --ignore-scripts"),
    })
    .default({ install_command: "npm ci --ignore-scripts" }),
  verification: z.object({
    commands: z.array(z.string().min(1)).default([]),
    require_tests_modified: z.boolean().default(true),
    test_patterns: z
      .array(z.string().min(1))
      .default(["**/*.test.*", "**/*.spec.*", "tests/**", "__tests__/**"]),
  }),
  constraints: z.object({
    max_files_changed: z.number().int().min(1).max(100).default(8),
    max_lines_added: z.number().int().min(1).max(5000).default(300),
    max_bytes_added: z.number().int().min(256).max(1_048_576).default(32768),
    allow_binary_files: z.boolean().default(false),
    allow_symlinks: z.boolean().default(false),
    allow_submodules: z.boolean().default(false),
    allowed_paths: z.array(z.string().min(1)).min(1),
    forbidden_paths: z
      .array(z.string().min(1))
      .default([".github/**", ".specify/**"]),
  }),
});

export type GateConfig = z.infer<typeof GateConfigSchema>;

/**
 * Loads and validates `.specify/gates.yml` from either a trusted git ref
 * (`git show <ref>:.specify/gates.yml`) or the local working directory.
 */
export function loadGateConfig(options: { fromGitRef?: string; cwd?: string } = {}): GateConfig {
  const rawYaml = options.fromGitRef
    ? execFileSync("git", ["show", `${options.fromGitRef}:.specify/gates.yml`], {
        cwd: options.cwd,
        encoding: "utf8",
      })
    : readFileSync(join(options.cwd ?? process.cwd(), ".specify/gates.yml"), "utf8");

  return GateConfigSchema.parse(parseYaml(rawYaml));
}
