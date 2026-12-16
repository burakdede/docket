import { PolicyError } from "../core/policy.js";
import { appendFileSync, readFileSync } from "node:fs";
import { z } from "zod";
import { parseCommand } from "../core/invitation.js";
import { githubReader } from "../github/read.js";
import { relationships } from "../github/relationships.js";
import { projectIssue, publisher, write, WriteError } from "./project.js";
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
    const publish: ReturnType<typeof publisher> = (target, status, body, comments, issue) => {
      (writer ??= publisher(repository))(target, status, body, comments, issue);
      if (!snapshot || process.env.GITHUB_EVENT_NAME !== "issue_comment" ||
          payload.action !== "created" || payload.issue.number !== target) return;
      const entry = comments.find((item) => item.id === payload.comment?.id);
      if (!entry || entry.created_at !== entry.updated_at || entry.user.id !== payload.comment.user.id) return;
      const command = parseCommand("created", entry.user.type, entry.body);
      if (command && (command.kind === "ready") === (target !== issue)) {
        write(`repos/${repository}/issues/comments/${entry.id}/reactions`, "POST", { content: "eyes" });
      }
    };
    repair(repository, number, snapshot, publish);
    if (snapshot) {
      for (const pr of snapshot.pulls) {
        projectReview(repository, snapshot, pr, source.policy, publish, undefined, Date.now(),
          () => source.inspect(number, snapshot.ownership.grant?.claimId));
      }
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
  if (error instanceof PolicyError) console.error(error.message);
  else console.error("Could not confirm GitHub state. Check permissions, label ownership and configuration before retrying.");
  process.exitCode = 1;
}
