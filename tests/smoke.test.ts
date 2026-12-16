import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

describe("CLI distribution", () => {
  it("installs the reviewed tarball and runs the docket executable through its npm link", () => {
    const dir = mkdtempSync(join(tmpdir(), "docket-install-"));
    try {
      const file = execFileSync("npm", ["pack", "--silent", "--pack-destination", dir], {
        encoding: "utf8",
      }).trim();
      execFileSync("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund", join(dir, file)], {
        cwd: dir,
        stdio: "pipe",
      });
      const executable = join(dir, "node_modules/.bin/docket");
      const version = execFileSync(executable, ["--version"], { cwd: dir, encoding: "utf8" });
      assert.equal(version.trim(), "0.2.0");
      const manifest = join(dir, "node_modules/@burakdede/docket/package.json");
      const pkg = JSON.parse(readFileSync(manifest, "utf8"));
      assert.equal(pkg.name, "@burakdede/docket");
      assert.equal(pkg.version, version.trim());
      assert.equal(pkg.private, undefined);
      assert.deepEqual(pkg.publishConfig, { access: "public", tag: "preview" });
      assert.equal(pkg.repository.url, "git+https://github.com/burakdede/docket.git");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
