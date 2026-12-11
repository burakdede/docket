#!/usr/bin/env node
import { Command } from "commander";

const program = new Command();

program
  .name("docket")
  .description("Spec-first, lease-protected open-source contributions for AI coding agents")
  .version("1.0.0");

program.parseAsync().catch((err: unknown) => {
  console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
