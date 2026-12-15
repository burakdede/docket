#!/usr/bin/env node
const assert = require("node:assert/strict");
const { readFileSync, writeFileSync } = require("node:fs");
const { basename } = require("node:path");

const agent = basename(process.argv[1]);
const args = process.argv.slice(2);
const value = flag => args[args.indexOf(flag) + 1];
assert.equal(process.env.GITHUB_TOKEN, undefined);
if (args.includes("--version")) {
  console.log(agent + " fixture");
} else if (args.includes("--help")) {
  console.log(agent === "codex" ? "--sandbox --output-schema --output-last-message --json"
    : "--print --output-format --json-schema");
} else {
  const prompt = agent === "codex" ? args.at(-1) : value("-p");
  const task = readFileSync(JSON.parse(prompt.match(/^Read the task in (.+)\. Leave/)[1]), "utf8");
  const { base, linked } = JSON.parse(readFileSync(process.env.FIXTURE_STATE));
  assert.ok(task.includes(base));
  assert.match(task, /AGENTS.md or CLAUDE.md/);
  if (linked) {
    assert.match(task, /Include ignored files/);
    assert.doesNotMatch(task, /resolved.ts/);
  } else {
    writeFileSync("new.txt", "new file");
  }
  const report = { result: "done", observations: ["File count 0 to 1"], checks: [], limitations: [] };
  if (agent === "codex") {
    assert.equal(value("--sandbox"), "workspace-write");
    assert.ok(JSON.parse(readFileSync(value("--output-schema"))).required.includes("checks"));
    writeFileSync(value("--output-last-message"), JSON.stringify(report));
    console.log(JSON.stringify({ type: "turn.completed" }));
  } else {
    assert.equal(value("--output-format"), "json");
    assert.ok(JSON.parse(value("--json-schema")).required.includes("checks"));
    assert.ok(!args.includes("--allowedTools"));
    console.log(JSON.stringify({ is_error: false, structured_output: report }));
  }
}
