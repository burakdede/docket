import { styleText } from "node:util";

const useColor = (): boolean =>
  Boolean(process.stdout.isTTY) && process.env.NO_COLOR === undefined;

export const ui = {
  bold: (text: string): string => (useColor() ? styleText("bold", text) : text),
  dim: (text: string): string => (useColor() ? styleText("dim", text) : text),
  cyan: (text: string): string => (useColor() ? styleText("cyan", text) : text),
  green: (text: string): string => (useColor() ? styleText("green", text) : text),
  yellow: (text: string): string => (useColor() ? styleText("yellow", text) : text),
  red: (text: string): string => (useColor() ? styleText("red", text) : text),
};

export function okLine(label: string, detail?: string): void {
  const badge = ui.green("[OK]");
  console.log(detail ? `${badge} ${label} ${ui.dim(detail)}` : `${badge} ${label}`);
}

export function failLine(label: string, detail?: string): void {
  const badge = ui.red("[MISSING]");
  console.error(detail ? `${badge} ${label} ${ui.dim(detail)}` : `${badge} ${label}`);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  return `${kb.toFixed(1)} KB`;
}

/**
 * Colorizes `git diff --stat` insertion (`+`) and deletion (`-`) markers for TTY output.
 */
export function formatDiffStat(diffStat: string): string {
  if (!useColor() || !diffStat) return diffStat;
  return diffStat
    .split("\n")
    .map((line) =>
      line.replace(/(\++)(-*)$/, (_m, plus: string, minus: string) =>
        `${plus ? ui.green(plus) : ""}${minus ? ui.red(minus) : ""}`
      )
    )
    .join("\n");
}

/**
 * Runs an async task with a lightweight Braille spinner when attached to an interactive TTY,
 * or logs a single clean status line in non-TTY / CI environments.
 */
export async function withSpinner<T>(label: string, task: () => Promise<T>): Promise<T> {
  if (!process.stdout.isTTY) {
    console.log(label);
    return task();
  }

  const frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
  let idx = 0;
  const timer = setInterval(() => {
    const frame = ui.cyan(frames[idx % frames.length] ?? "⠋");
    process.stdout.write(`\r${frame} ${label}`);
    idx++;
  }, 80);

  try {
    const result = await task();
    clearInterval(timer);
    process.stdout.write(`\r${ui.green("✔")} ${label}\n`);
    return result;
  } catch (err) {
    clearInterval(timer);
    process.stdout.write(`\r${ui.red("✖")} ${label}\n`);
    throw err;
  }
}
