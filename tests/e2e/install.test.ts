import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import assert from "node:assert/strict";

it("previews only two workflows and preserves existing conventions on repeat", () => {
  const cwd = mkdtempSync(join(tmpdir(), "docket-active-"));
  const run = (...args: string[]) => execFileSync("node", [join(process.cwd(), "dist/cli.js"), "init", ...args],
    { cwd, encoding: "utf8", stdio: "pipe" });
  try {
    assert.match(run("--dry-run"), /docket_signal.yml, docket.yml/);
    assert.ok(!existsSync(join(cwd, ".github")));
    const folder = join(cwd, ".github/workflows");
    mkdirSync(folder, { recursive: true });
    const ci = join(folder, "ci.yml");
    writeFileSync(ci, "name: ci\n");
    const legacy = join(folder, "custom.yml");
    writeFileSync(legacy, readFileSync("tests/fixtures/legacy/docket-lease.yml"));
    assert.match(run("--dry-run"), /custom.yml/);
    assert.throws(() => run(), { status: 2 });
    assert.ok(!existsSync(join(folder, "docket.yml")));
    rmSync(legacy);
    run();
    assert.equal(readFileSync(ci, "utf8"), "name: ci\n");
    assert.ok(!existsSync(join(cwd, ".specify")));
    assert.match(run(), /no new workflows/);
    writeFileSync(join(folder, "docket.yml"), "custom");
    assert.throws(() => run(), { status: 2 });
    assert.equal(readFileSync(join(folder, "docket.yml"), "utf8"), "custom");
    rmSync(folder, { recursive: true });
    symlinkSync(tmpdir(), folder);
    assert.throws(() => run(), { status: 2 });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
