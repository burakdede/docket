import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

describe("docket baseline", () => {
  it("exposes version 1.0.0 in package.json", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
      name: string;
      version: string;
    };
    assert.equal(pkg.name, "docket");
    assert.equal(pkg.version, "1.0.0");
  });
});
