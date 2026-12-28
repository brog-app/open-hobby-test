import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");

mkdirSync(join(rootDir, "dist", "esm"), { recursive: true });
mkdirSync(join(rootDir, "dist", "cjs"), { recursive: true });

writeFileSync(
  join(rootDir, "dist", "esm", "package.json"),
  JSON.stringify({ type: "module" }, null, 2) + "\n",
  "utf8"
);

writeFileSync(
  join(rootDir, "dist", "cjs", "package.json"),
  JSON.stringify({ type: "commonjs" }, null, 2) + "\n",
  "utf8"
);

console.log("[finalize-dist] Wrote dist/esm/package.json and dist/cjs/package.json.");
