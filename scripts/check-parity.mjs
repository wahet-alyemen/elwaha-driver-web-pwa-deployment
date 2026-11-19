// Parity check: ar.json and en.json must carry identical key sets.
// Run: pnpm i18n:check
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "i18n");

function keys(obj, prefix = "") {
  const out = [];
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object") out.push(...keys(v, path));
    else out.push(path);
  }
  return out;
}

const ar = JSON.parse(readFileSync(join(dir, "ar.json"), "utf8"));
const en = JSON.parse(readFileSync(join(dir, "en.json"), "utf8"));

const arKeys = new Set(keys(ar));
const enKeys = new Set(keys(en));

const missingInAr = [...enKeys].filter((k) => !arKeys.has(k));
const missingInEn = [...arKeys].filter((k) => !enKeys.has(k));

if (missingInAr.length || missingInEn.length) {
  for (const k of missingInAr) console.error(`missing in ar.json: ${k}`);
  for (const k of missingInEn) console.error(`missing in en.json: ${k}`);
  process.exit(1);
}

console.log(`i18n parity OK (${enKeys.size} keys)`);
