import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/action/index.ts"],
  outDir: "action",
  format: "esm",
  target: "node24",
  minify: true,
  clean: false,
  deps: { alwaysBundle: [/./], onlyBundle: ["zod", "picomatch", "yaml"] },
});
