import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

const root = path.resolve(import.meta.dirname, "..");
const budgets = [
  { file: "packages/core/dist/index.js", max: 55 * 1024 },
  { file: "packages/core/dist/index.cjs", max: 50 * 1024 },
  { file: "packages/core/dist/style.css", max: 5.5 * 1024 },
  { file: "packages/vue/dist/index.js", max: 12 * 1024 },
  { file: "packages/vue/dist/index.cjs", max: 11 * 1024 },
  { file: "packages/react/dist/index.js", max: 12 * 1024 },
  { file: "packages/react/dist/index.cjs", max: 11 * 1024 },
];

let failed = false;
const rows = [];
for (const { file, max } of budgets) {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) {
    console.error(`missing build output: ${file} (run pnpm build first)`);
    failed = true;
    continue;
  }
  const raw = fs.readFileSync(full);
  const gzip = gzipSync(raw, { level: 9 }).length;
  const ok = gzip <= max;
  if (!ok) failed = true;
  rows.push({ file, raw: raw.length, gzip, max, ok });
}

for (const row of rows) {
  const status = row.ok ? "ok" : "OVER";
  console.log(
    `${status.padEnd(4)} ${row.file.padEnd(36)} raw ${String(row.raw).padStart(7)} B  gzip ${String(row.gzip).padStart(6)} B  budget ${row.max} B`,
  );
}
if (failed) {
  console.error("Bundle size budget exceeded.");
  process.exit(1);
}
