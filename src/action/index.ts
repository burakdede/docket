import { appendFileSync, readFileSync } from "node:fs";
import { z } from "zod";
import { githubReader } from "../github/read.js";
import { relationships } from "../github/relationships.js";
import { projectIssue, publisher } from "./project.js";
import { route } from "./route.js";

try {
  const repository = process.env.GITHUB_REPOSITORY!;
  const payload = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH!, "utf8"));
  process.env.GH_TOKEN = process.env.INPUT_TOKEN;
  const issues = route(process.env.GITHUB_EVENT_NAME!, repository, payload, relationships(repository));
  if (process.env.INPUT_ISSUE) {
    const number = z.coerce.number().int().positive().parse(process.env.INPUT_ISSUE);
    if (!issues.includes(number)) throw new Error("Unrelated issue");
    const snapshot = githubReader(repository).inspect(number);
    if (snapshot) projectIssue(snapshot, publisher(repository));
  } else {
    appendFileSync(process.env.GITHUB_OUTPUT!, `issues=${JSON.stringify(issues)}\n`);
  }
} catch {
  console.error("Could not confirm GitHub state. Check permissions, label ownership and configuration before retrying.");
  process.exitCode = 1;
}
