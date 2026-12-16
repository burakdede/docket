import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parse as parseYaml } from "yaml";
import { createProgram, confirmDiff, reviewSubmission, detectEcosystem, initRepository } from "../../src/cli.js";
import { GateConfigSchema } from "../../src/gate/schema.js";
import { generateCompletionScript } from "../../src/ui/completion.js";

describe("CLI core commands", () => {
  it("detects Node, Python, Rust, Go, and fallback ecosystems", () => {
    const dir = mkdtempSync(join(tmpdir(), "docket-eco-test-"));
    try {
      const nodeFull = join(dir, "node-full");
      mkdirSync(nodeFull, { recursive: true });
      writeFileSync(
        join(nodeFull, "package.json"),
        JSON.stringify({ scripts: { typecheck: "tsc", lint: "eslint", test: "node --test" } }),
        "utf8"
      );
      assert.deepEqual(detectEcosystem(nodeFull).verifyCmds, [
        "npm run typecheck",
        "npm run lint",
        "npm test",
      ]);

      const nodeEmpty = join(dir, "node-empty");
      mkdirSync(nodeEmpty, { recursive: true });
      writeFileSync(join(nodeEmpty, "package.json"), JSON.stringify({}), "utf8");
      assert.deepEqual(detectEcosystem(nodeEmpty).verifyCmds, ["npm test"]);

      const rustDir = join(dir, "rust");
      mkdirSync(rustDir, { recursive: true });
      writeFileSync(join(rustDir, "Cargo.toml"), "[package]\nname='demo'\n", "utf8");
      assert.equal(detectEcosystem(rustDir).installCmd, "cargo fetch");
      assert.deepEqual(detectEcosystem(rustDir).verifyCmds, ["cargo test"]);

      const fallbackDir = join(dir, "fallback");
      mkdirSync(fallbackDir, { recursive: true });
      assert.deepEqual(detectEcosystem(fallbackDir).verifyCmds, ["npm test"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("initRepository scaffolds valid gates.yml across ecosystems without clobbering constitution", () => {
    const dir = mkdtempSync(join(tmpdir(), "docket-init-test-"));
    try {
      // Python repo fixture
      const pyDir = join(dir, "py");
      mkdirSync(pyDir, { recursive: true });
      writeFileSync(join(pyDir, "pyproject.toml"), "[project]\nname='demo'\n", "utf8");
      const pyRes = initRepository({ cwd: pyDir, local: true });
      assert.ok("installCmd" in pyRes);
      assert.equal(pyRes.installCmd, "pip install -e .[dev]");
      assert.deepEqual(pyRes.verifyCmds, ["pytest"]);
      const generated = parseYaml(readFileSync(join(pyDir, ".specify/gates.yml"), "utf8"));
      GateConfigSchema.parse(generated);
      assert.deepEqual(Object.keys(generated), ["version", "verification", "constraints"]);
      assert.equal(generated.verification.require_tests_modified, false);

      // Go repo fixture with existing constitution & --workflows
      const goDir = join(dir, "go");
      mkdirSync(join(goDir, ".specify/memory"), { recursive: true });
      writeFileSync(join(goDir, "go.mod"), "module example.com/demo\n", "utf8");
      writeFileSync(join(goDir, ".specify/memory/constitution.md"), "Custom rules.\n", "utf8");
      const goRes = initRepository({ cwd: goDir, local: true });
      assert.ok("installCmd" in goRes);
      assert.equal(goRes.installCmd, "go mod download");
      assert.deepEqual(goRes.verifyCmds, ["go test ./..."]);
      assert.equal(goRes.copiedWorkflows.length, 2);
      assert.equal(
        readFileSync(join(goDir, ".specify/memory/constitution.md"), "utf8"),
        "Custom rules.\n"
      );
      assert.ok(existsSync(join(goDir, ".github/workflows/docket_signal.yml")));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("generates shell completions for bash, zsh, and fish", () => {
    assert.match(generateCompletionScript("bash"), /complete -F _docket_completions docket/);
    assert.match(generateCompletionScript("zsh"), /#compdef docket/);
    assert.match(generateCompletionScript("fish"), /complete -c docket/);
  });

  it("executes verify and clean via built CLI", () => {
    const dir = mkdtempSync(join(tmpdir(), "docket-cli-verify-"));
    const docketHome = join(dir, "docket-home");
    const repoDir = join(dir, "repo");
    mkdirSync(repoDir, { recursive: true });

    try {
      execFileSync("git", ["init", "-b", "main"], { cwd: repoDir, stdio: "pipe" });
      execFileSync("git", ["config", "user.name", "Test"], { cwd: repoDir, stdio: "pipe" });
      execFileSync("git", ["config", "user.email", "test@example.com"], {
        cwd: repoDir,
        stdio: "pipe",
      });
      mkdirSync(join(repoDir, "src"), { recursive: true });
      mkdirSync(join(repoDir, "tests"), { recursive: true });
      writeFileSync(
        join(repoDir, "package.json"),
        JSON.stringify({ name: "demo", scripts: { test: "node -e 'process.exit(0)'" } }),
        "utf8"
      );
      initRepository({ cwd: repoDir, local: true });
      writeFileSync(join(repoDir, "src/a.ts"), "export const a = 1;\n", "utf8");
      execFileSync("git", ["add", "."], { cwd: repoDir, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "base"], { cwd: repoDir, stdio: "pipe" });
      const baseSha = execFileSync("git", ["rev-parse", "HEAD"], {
        cwd: repoDir,
        encoding: "utf8",
      }).trim();

      writeFileSync(join(repoDir, "src/a.ts"), "export const a = 2;\n", "utf8");
      writeFileSync(join(repoDir, "tests/a.test.ts"), "export const ok = true;\n", "utf8");
      execFileSync("git", ["add", "."], { cwd: repoDir, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "change"], { cwd: repoDir, stdio: "pipe" });

      const cliPath = join(process.cwd(), "dist/cli.js");
      const out = execFileSync("node", [cliPath, "verify", "--trust-project", "--base", baseSha], {
        cwd: repoDir,
        encoding: "utf8",
      });
      assert.match(out, /Inspected 2 files/);

      // Test clean
      mkdirSync(join(docketHome, "workspaces/demo-issue-1"), { recursive: true });
      const cleanOut = execFileSync("node", [cliPath, "clean"], {
        env: { ...process.env, DOCKET_HOME: docketHome },
        encoding: "utf8",
      });
      assert.ok(existsSync(join(docketHome, "workspaces/demo-issue-1")));
      assert.match(cleanOut, /No safe workspaces/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("runs doctor, verify failure/--json, and invalid completion via built CLI", () => {
    const cliPath = join(process.cwd(), "dist/cli.js");
    const dir = mkdtempSync(join(tmpdir(), "docket-cli-doctor-"));
    const binDir = join(dir, "bin");
    const repoDir = join(dir, "repo");
    mkdirSync(binDir, { recursive: true });
    mkdirSync(repoDir, { recursive: true });

    try {
      // Mock git, gh, claude for passing doctor
      for (const tool of ["git", "gh", "claude"]) {
        const p = join(binDir, tool);
        writeFileSync(p, `#!/bin/sh\necho "${tool} 1.0.0"\nexit 0\n`, "utf8");
        chmodSync(p, 0o755);
      }

      const unsupported = spawnSync(process.execPath, [cliPath, "doctor"], { env: { PATH: binDir }, encoding: "utf8" });
      assert.doesNotMatch(unsupported.stdout, /Available agents: claude/);
      assert.match(unsupported.stdout, /claude.*--json-schema/i);
      writeFileSync(join(binDir, "claude"), `#!/bin/sh
if [ "$1" = "--version" ]; then echo "Claude Code 1"; else echo "--print --output-format --json-schema"; fi
`);
      const okDoc = spawnSync(process.execPath, [cliPath, "doctor"], {
        env: { PATH: binDir },
        encoding: "utf8",
      });
      assert.equal(okDoc.status, 0);
      assert.match(okDoc.stdout, /Available agents: claude/);

      rmSync(join(binDir, "claude"));
      const manual = spawnSync(process.execPath, [cliPath, "doctor"], { env: { PATH: binDir }, encoding: "utf8" });
      assert.equal(manual.status, 0);
      assert.match(manual.stdout, /optional/i);

      // Empty PATH -> failing doctor
      const failDoc = spawnSync(process.execPath, [cliPath, "doctor"], {
        env: { PATH: join(dir, "empty-bin") },
        encoding: "utf8",
      });
      assert.equal(failDoc.status, 1);
      assert.match(failDoc.stderr, /\[MISSING\]/);

      // Invalid completion shell
      const badComp = spawnSync("node", [cliPath, "completion", "powershell"], {
        encoding: "utf8",
      });
      assert.equal(badComp.status, 1);
      assert.match(badComp.stderr, /Unsupported shell/);

      // Failing verify (--json and text)
      execFileSync("git", ["init", "-b", "main"], { cwd: repoDir, stdio: "pipe" });
      execFileSync("git", ["config", "user.name", "Test"], { cwd: repoDir, stdio: "pipe" });
      execFileSync("git", ["config", "user.email", "test@example.com"], {
        cwd: repoDir,
        stdio: "pipe",
      });
      initRepository({ cwd: repoDir, local: true });
      execFileSync("git", ["add", "."], { cwd: repoDir, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "base"], { cwd: repoDir, stdio: "pipe" });

      const failVerify = spawnSync("node", [cliPath, "verify", "--base", "HEAD"], {
        cwd: repoDir,
        encoding: "utf8",
      });
      assert.equal(failVerify.status, 4);
      assert.match(failVerify.stderr, /empty_diff/);

      const failVerifyJson = spawnSync("node", [cliPath, "verify", "--base", "HEAD", "--json"], {
        cwd: repoDir,
        encoding: "utf8",
      });
      assert.equal(failVerifyJson.status, 4);
      assert.equal(JSON.parse(failVerifyJson.stdout).passed, false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("exposes expected commands on commander program and executes in-process actions", async () => {
    const names = createProgram().commands.map((c) => c.name());
    assert.deepEqual(names, ["preview", "doctor", "init", "verify", "clean", "completion", "grab", "resume", "release", "submit", "inspect", "list"]);

    const dir = mkdtempSync(join(tmpdir(), "docket-inproc-"));
    const prevCwd = process.cwd();
    const prevHome = process.env.DOCKET_HOME;
    const prevExitCode = process.exitCode;
    process.env.DOCKET_HOME = join(dir, "docket-home");
    try {
      execFileSync("git", ["init", "-b", "main"], { cwd: dir, stdio: "pipe" });
      execFileSync("git", ["config", "user.name", "Test"], { cwd: dir, stdio: "pipe" });
      execFileSync("git", ["config", "user.email", "test@example.com"], {
        cwd: dir,
        stdio: "pipe",
      });
      mkdirSync(join(dir, "src"), { recursive: true });
      mkdirSync(join(dir, "tests"), { recursive: true });
      writeFileSync(
        join(dir, "package.json"),
        JSON.stringify({ name: "demo", scripts: { test: "node -e 'process.exit(0)'" } }),
        "utf8"
      );

      process.chdir(dir);
      await createProgram().parseAsync(["node", "docket", "init", "--local"]);
      const gates = join(dir, ".specify/gates.yml");
      assert.ok(existsSync(gates));
      const original = readFileSync(gates, "utf8");
      await createProgram().parseAsync(["node", "docket", "init", "--dry-run"]);
      assert.equal(readFileSync(gates, "utf8"), original);

      writeFileSync(join(dir, "src/x.ts"), "export const x = 1;\n", "utf8");
      execFileSync("git", ["add", "."], { cwd: dir, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "base"], { cwd: dir, stdio: "pipe" });
      const baseSha = execFileSync("git", ["rev-parse", "HEAD"], {
        cwd: dir,
        encoding: "utf8",
      }).trim();

      writeFileSync(join(dir, "src/x.ts"), "export const x = 2;\n", "utf8");
      writeFileSync(join(dir, "tests/x.test.ts"), "export const ok = true;\n", "utf8");
      execFileSync("git", ["add", "."], { cwd: dir, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "feat"], { cwd: dir, stdio: "pipe" });

      await createProgram().parseAsync(["node", "docket", "verify", "--trust-project", "--base", baseSha, "--json"]);
      await createProgram().parseAsync(["node", "docket", "verify", "--trust-project", "--base", baseSha]);
      await createProgram().parseAsync(["node", "docket", "clean"]);
      await createProgram().parseAsync(["node", "docket", "doctor"]);
      await createProgram().parseAsync(["node", "docket", "completion", "bash"]);

      assert.deepEqual(initRepository({ cwd: dir }).copiedWorkflows, []);
      assert.equal(existsSync(join(dir, ".specify/memory/constitution.md")), false);

      const inStream = new PassThrough();
      const outStream = new PassThrough();
      inStream.end("y\n");
      assert.equal(
        await confirmDiff("Proceed? ", { input: inStream, output: outStream }),
        true
      );

      await createProgram().parseAsync(["node", "docket", "grab", "acme/widget#42", "--agent", "bad"]);
      assert.equal(process.exitCode, 2);

      // Test in-process release with a gh shim and doctor failure when PATH is empty
      const binShim = join(dir, "shim-bin");
      mkdirSync(binShim, { recursive: true });
      writeFileSync(join(binShim, "gh"), "#!/bin/sh\nexit 0\n", "utf8");
      chmodSync(join(binShim, "gh"), 0o755);
      const prevPath = process.env.PATH ?? "";
      process.env.PATH = `${binShim}:${prevPath}`;
      try {
        await createProgram().parseAsync(["node", "docket", "release", "acme/widget#42"]);
      } finally {
        process.env.PATH = prevPath;
      }

      process.env.PATH = join(dir, "missing-bin");
      try {
        await createProgram().parseAsync(["node", "docket", "doctor"]);
        assert.equal(process.exitCode, 1);
      } finally {
        process.env.PATH = prevPath;
      }
    } finally {
      process.exitCode = prevExitCode;
      process.chdir(prevCwd);
      if (prevHome === undefined) {
        delete process.env.DOCKET_HOME;
      } else {
        process.env.DOCKET_HOME = prevHome;
      }
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

it("reviews a draft without publishing on quit, EOF or arbitrary input", async () => {
  const draft = { repository: "owner/repo", actor: "lee", branch: "patch", base: "main",
    title: "Respect retry limits", body: "Waited five seconds", commit: "a".repeat(40) };
  for (const [keys, expected] of [["d\np\ns\n", true], ["x\nq\n", false], ["", false], ["\n", false]] as const) {
    const input = new PassThrough();
    const output = new PassThrough();
    const decision = reviewSubmission({ draft, patch: "+delay\x1b[2J", summary: "2 files" }, { input, output });
    input.end(keys);
    assert.equal(await decision, expected);
    const screen = output.read().toString();
    assert.match(screen, /2 files/);
    if (expected) {
      assert.match(screen, /\+delay/);
      assert.match(screen, /Waited five seconds/);
      assert.doesNotMatch(screen, /\x1b/);
    }
  }
});

it("requires a separate evidence decision before pushing an agent draft", async () => {
  const draft = { repository: "owner/repo", actor: "lee", branch: "patch", base: "main",
    title: "Respect retry limits", body: "Waited five seconds", commit: "a".repeat(40) };
  for (const [keys, allowed] of [["s\n", false], ["e\nq\n", false], ["e\ns\n", true]] as const) {
    const input = new PassThrough();
    const output = new PassThrough();
    const preview = { draft, patch: "+delay", summary: "2 files", evidenceDraft: "Waited five seconds" };
    const result = reviewSubmission(preview, { input, output });
    input.end(keys);
    assert.equal(await result, allowed);
    assert.match(output.read().toString(), /Waited five seconds/);
  }
});

it("keeps disclosure acknowledgement separate from viewing evidence and publication", async () => {
  const draft = { repository: "owner/repo", actor: "lee", branch: "patch", base: "main",
    title: "Count files", body: "My disclosure", commit: "a".repeat(40) };
  for (const [keys, expected] of [["e\ns\n", false], ["a\nq\n", false], ["e\na\ns\n", true]] as const) {
    const input = new PassThrough();
    const output = new PassThrough();
    const decision = reviewSubmission({ draft, patch: "+file", summary: "1 file",
      evidence: "Count rose to 2", disclosureRequired: true }, { input, output });
    input.end(keys);
    assert.equal(await decision, expected);
    const screen = output.read().toString();
    assert.match(screen, /disclosure/);
    if (keys.startsWith("e")) assert.match(screen, /Count rose to 2/);
    assert.equal(draft.body, "My disclosure");
  }
});

it("rejects ambiguous or renamed CI triggers and quotes the chosen name as data", () => {
  const cwd = mkdtempSync(join(tmpdir(), "docket-triggers-"));
  try {
    const folder = join(cwd, ".github/workflows");
    mkdirSync(folder, { recursive: true });
    const name = "Build: [node, macOS] $&";
    const source = "name: " + JSON.stringify(name) + "\non: [pull_request]";
    writeFileSync(join(folder, "build.yml"), source);
    writeFileSync(join(folder, "duplicate.yml"), source);
    writeFileSync(join(folder, "invalid.yml"), "name: [");
    writeFileSync(join(folder, "loop.yml"), "name: Docket\non: pull_request");
    assert.deepEqual(initRepository({ cwd, dryRun: true }).available, []);
    assert.throws(() => initRepository({ cwd, ciWorkflow: [name] }), /unique/);
    rmSync(join(folder, "duplicate.yml"));
    const plan = initRepository({ cwd, ciWorkflow: [name, name] });
    assert.deepEqual(plan.triggers, ["Docket PR signal", name]);
    const file = join(folder, "docket.yml");
    const writer = readFileSync(file, "utf8");
    assert.deepEqual(parseYaml(writer).on.workflow_run.workflows, plan.triggers);
    assert.deepEqual(initRepository({ cwd }).triggers, plan.triggers);
    writeFileSync(join(folder, "build.yml"), "name: Renamed\non: pull_request");
    assert.throws(() => initRepository({ cwd }), /renamed/);
    assert.equal(readFileSync(file, "utf8"), writer);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
