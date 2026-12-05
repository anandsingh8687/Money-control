// Bundles the Worker to dist/worker.js: a syntax and size check for CI. `wrangler deploy` bundles on its own.

import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));

const result = await build({
  entryPoints: [here("src/index.ts")],
  outfile: here("dist/worker.js"),
  bundle: true,
  format: "esm",
  platform: "neutral",
  target: "es2022",
  alias: { "@pc/core": here("../../packages/core/src/index.ts") },
  metafile: true,
  logLevel: "warning",
});

const bytes = Object.values(result.metafile.outputs).reduce((n, o) => n + o.bytes, 0);
console.log(`worker: dist/worker.js ${(bytes / 1024).toFixed(1)} KiB`);
