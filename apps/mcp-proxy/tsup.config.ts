import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  dts: { tsconfig: "tsconfig.build.json" },
  tsconfig: "tsconfig.build.json",
  noExternal: ["@sentinel/sdk", "@sentinel/shared"],
  banner: { js: "#!/usr/bin/env node" },
  clean: true,
  sourcemap: true,
  target: "node22",
});
