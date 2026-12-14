import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { defineConfig } from "tsdown";

const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
const packages = Object.keys(lock.packages).filter((dir) => dir && !lock.packages[dir].dev);

export default defineConfig({
  entry: ["src/action/index.ts"],
  outDir: "action",
  format: "esm",
  target: "node24",
  minify: true,
  deps: {
    alwaysBundle: [/./],
    onlyBundle: packages.map((dir) => dir.split("node_modules/").at(-1)!),
  },
  onSuccess() {
    const notices = packages.map((dir) => {
      const file = readdirSync(dir).find((name) => /^licen[sc]e(\.md|\.txt)?$/i.test(name));
      if (!file) throw new Error(`Missing license in ${dir}`);
      return `${dir} · ${lock.packages[dir].version}\n\n${readFileSync(`${dir}/${file}`, "utf8").trim()}`;
    });
    writeFileSync("action/THIRD_PARTY_LICENSES.txt", notices.join("\n\n") + "\n");
  },
});
