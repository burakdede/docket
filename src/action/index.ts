import { appendFileSync, readFileSync } from "node:fs";
import { z } from "zod";
import { githubReader } from "../github/read.js";
import { relationships } from "../github/relationships.js";
import { projectIssue, publisher, WriteError } from "./project.js";
import { projectReview } from "./review.js";
import { adjudicate } from "./claims.js";
import { repair } from "./repair.js";
import { route } from "./route.js";

try {
  const repository = process.env.GITHUB_REPOSITORY!;
  const payload = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH!, "utf8"));
  process.env.GH_TOKEN = process.env.INPUT_TOKEN;
  const issues = route(process.env.GITHUB_EVENT_NAME!, repository, payload, relationships(repository));
  if (process.env.INPUT_ISSUE) {
    const number = z.coerce.number().int().positive().parse(process.env.INPUT_ISSUE);
    if (!issues.includes(number)) throw new Error("Unrelated issue");
    const source = githubReader(repository);
    const snapshot = adjudicate(source, number, process.env.GITHUB_EVENT_NAME === "issue_comment" ? payload : null);
    let writer: ReturnType<typeof publisher> | undefined;
    const publish: ReturnType<typeof publisher> = (...args) => (writer ??= publisher(repository))(...args);
    repair(repository, number, snapshot, publish);
    if (snapshot) {
      for (const pr of snapshot.pulls) projectReview(repository, snapshot, pr, source.policy, publish);
      projectIssue(snapshot, publish);
      if (process.env.GITHUB_STEP_SUMMARY) {
        appendFileSync(process.env.GITHUB_STEP_SUMMARY, `Issue #${number} · ${snapshot.facts.state} · revision ${snapshot.facts.revision}\n`);
      }
    }
  } else {
    appendFileSync(process.env.GITHUB_OUTPUT!, `issues=${JSON.stringify(issues)}\n`);
  }
} catch (error) {
  if (error instanceof WriteError) console.error(error.message);
  console.error("Could not confirm GitHub state. Check permissions, label ownership and configuration before retrying.");
  process.exitCode = 1;
}
