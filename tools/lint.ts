// The repository's own checks, beyond types and tests:
//   1. no secrets, phone numbers, PAN or Aadhaar numbers in any tracked file (the repository is public);
//   2. no banned claim in the page or in any ad's copy, and the partner is never named where customers look;
//   3. a change to code, ads or config also updates docs/CONTEXT.md (AGENTS.md §2).
// Usage: npm run lint            (checks 1–2; check 3 against LINT_BASE or origin/main when available)
//        LINT_BASE=<sha> npm run lint

import { execSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { bannedIn } from "../packages/core/src/copy.ts";

const sh = (c: string) => { try { return execSync(c, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return ""; } };
const problems: string[] = [];
const BINARY = /\.(png|jpe?g|gif|webp|mp4|mov|webm|wav|mp3|m4a|ogg|woff2?|ttf|otf|pdf|zip|ico)$/i;
const files = [...new Set([...sh("git ls-files").split("\n"), ...sh("git ls-files --others --exclude-standard").split("\n")])]
  .filter((f) => f && existsSync(f) && !BINARY.test(f) && !/package-lock\.json$/.test(f));

// 1. secrets and personal data
const SECRET = [
  [/EAA[A-Za-z0-9]{30,}/, "Meta access token"], [/sk-or-v1-[a-f0-9]{20,}/, "OpenRouter key"], [/sk-[A-Za-z0-9]{32,}/, "API secret key"],
  [/AKIA[0-9A-Z]{16}/, "AWS key"], [/gh[pousr]_[A-Za-z0-9]{30,}/, "GitHub token"], [/xox[abpr]-[A-Za-z0-9-]{10,}/, "Slack token"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "private key"], [/AIza[0-9A-Za-z_-]{35}/, "Google API key"],
] as const;
const PII = [
  [/(?<![\w.])(?:\+91[\s-]?)?[6-9]\d{9}(?![\w.])/, "Indian mobile number"],
  [/\b[A-Z]{3}[PCHFATBLJG][A-Z]\d{4}[A-Z]\b/, "PAN"],
  [/(?<![\w.])[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}(?![\w.])/, "Aadhaar-like number"],
] as const;
for (const f of files) {
  const text = readFileSync(f, "utf8");
  text.split("\n").forEach((line, i) => {
    if (/lint-allow/.test(line)) return;
    for (const [re, what] of [...SECRET, ...PII]) if (re.test(line)) problems.push(`${f}:${i + 1}: looks like a ${what}`);
  });
}

// 2. claims and the partner's name where customers look
// Words a customer reads: the public pages and their scripts, and the ads. Stylesheets carry no claims ("100%" is a
// width there), the dashboard is behind the admin token, and ads.json is walked field by field below so its
// guardrail notes (which name the banned words on purpose) are skipped.
const INTERNAL = /^apps\/web\/(admin\.html|src\/(admin|chart|md)\.ts)$/;
const customerFacing = files.filter((f) => !INTERNAL.test(f) && (/^apps\/web\/[^/]+\.html$/.test(f) || /^apps\/web\/src\/.+\.ts$/.test(f) || /^ads\/.+\.(md|html|js|mjs)$/.test(f)));
for (const f of customerFacing) {
  if (/^ads\/(README|BRIEF|PIPELINE)\.md$/.test(f)) continue; // internal notes about the rules themselves
  const text = readFileSync(f, "utf8");
  text.split("\n").forEach((line, i) => {
    if (/lint-allow/.test(line)) return;
    for (const hit of bannedIn(line)) problems.push(`${f}:${i + 1}: banned claim /${hit}/`);
  });
}
if (existsSync("ads/ads.json")) {
  const ads = JSON.parse(readFileSync("ads/ads.json", "utf8")) as { ads: Record<string, unknown>[] };
  const strings: string[] = [];
  const walk = (v: unknown) => { if (typeof v === "string") strings.push(v); else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === "object") Object.values(v).forEach(walk); };
  walk(ads.ads.map((a) => ({ ...a, guardrail: undefined })));
  for (const s of strings) for (const hit of bannedIn(s)) problems.push(`ads/ads.json: banned claim /${hit}/ in "${s.slice(0, 60)}"`);
}

// 3. the context file moves with the code
const base = process.env.LINT_BASE || (sh("git rev-parse --verify -q origin/main") && sh("git merge-base HEAD origin/main"));
if (base && !/^0+$/.test(base)) {
  const changed = sh(`git diff --name-only ${base} HEAD`).split("\n").filter(Boolean);
  const needs = changed.filter((f) => /^(apps|packages|tools|ads|\.github)\//.test(f) || /^(package\.json|tsconfig\.json|vitest\.config\.ts)$/.test(f));
  if (needs.length && !changed.includes("docs/CONTEXT.md")) {
    problems.push(`docs/CONTEXT.md was not updated, but ${needs.length} file(s) changed since ${base.slice(0, 8)} (e.g. ${needs[0]}). Add a Session log entry (AGENTS.md §2).`);
  }
} else console.log("lint: no base commit to compare, skipping the CONTEXT.md check");

for (const f of ["AGENTS.md", "CLAUDE.md", "docs/CONTEXT.md", "docs/STATUS.md", "docs/SPEC.md"]) if (!existsSync(f)) problems.push(`${f} is missing`);

if (problems.length) { console.error(problems.join("\n")); console.error(`\nlint: ${problems.length} problem(s)`); process.exit(1); }
console.log(`lint: ${files.length} files clean`);
