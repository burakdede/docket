import { appendFileSync, readFileSync } from "node:fs";
import { relationships } from "../github/relationships.js";
import { route } from "./route.js";

try {
  const repository = process.env.GITHUB_REPOSITORY!;
  const payload = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH!, "utf8"));
  process.env.GH_TOKEN = process.env.INPUT_TOKEN;
  const issues = route(process.env.GITHUB_EVENT_NAME!, repository, payload, relationships(repository));
  appendFileSync(process.env.GITHUB_OUTPUT!, `issues=${JSON.stringify(issues)}\n`);
} catch {
  console.error("Unable to resolve current GitHub relationships. No issue was updated.");
  process.exitCode = 1;
}
