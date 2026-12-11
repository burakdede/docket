import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  failLine,
  formatBytes,
  formatDiffStat,
  okLine,
  ui,
  withSpinner,
} from "../../src/ui/terminal.js";

describe("terminal UI helpers", () => {
  it("formats bytes and diff stats in both non-TTY and TTY modes", () => {
    assert.equal(formatBytes(512), "512 B");
    assert.equal(formatBytes(2048), "2.0 KB");
    assert.equal(formatDiffStat(""), "");
    assert.equal(formatDiffStat(" src/a.ts | 2 +-"), " src/a.ts | 2 +-");

    const prevTTY = process.stdout.isTTY;
    const prevNoColor = process.env.NO_COLOR;
    delete process.env.NO_COLOR;
    Object.defineProperty(process.stdout, "isTTY", { value: true, configurable: true });
    try {
      assert.ok(ui.bold("hi").includes("hi"));
      assert.ok(ui.yellow("warn").includes("warn"));
      assert.ok(formatDiffStat(" src/a.ts | 2 +-").includes("src/a.ts"));
      okLine("Git");
      okLine("Git", "2.40");
      failLine("Git");
      failLine("Git", "missing");
    } finally {
      Object.defineProperty(process.stdout, "isTTY", { value: prevTTY, configurable: true });
      if (prevNoColor !== undefined) process.env.NO_COLOR = prevNoColor;
    }
  });

  it("runs withSpinner in non-TTY and TTY modes (success and failure)", async () => {
    const res1 = await withSpinner("Non-TTY task", async () => 42);
    assert.equal(res1, 42);

    const prevTTY = process.stdout.isTTY;
    Object.defineProperty(process.stdout, "isTTY", { value: true, configurable: true });
    const origWrite = process.stdout.write.bind(process.stdout);
    process.stdout.write = (() => true) as typeof process.stdout.write;
    try {
      const res2 = await withSpinner("TTY task", async () => {
        await new Promise((r) => setTimeout(r, 95));
        return "ok";
      });
      assert.equal(res2, "ok");

      await assert.rejects(
        () =>
          withSpinner("TTY failing task", async () => {
            throw new Error("boom");
          }),
        /boom/
      );
    } finally {
      process.stdout.write = origWrite;
      Object.defineProperty(process.stdout, "isTTY", { value: prevTTY, configurable: true });
    }
  });
});
