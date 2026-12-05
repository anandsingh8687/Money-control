// A month of synthetic data through the whole loop, so you can see every output before launch:
//   npm run demo [-- --clicks 4800 --seed 42]
// Writes, under data/demo/ (git-ignored): clicks.csv (the dashboard export format), partner.csv (as the partner
// would send it), spend.csv (as Ads Manager exports it); then runs the loop on those files into reports/demo/.
// Every row is fake. Open apps/web (npm run dev → /admin.html) for the same data in the dashboard.

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { exportClicksCsv, synthetic, syntheticPartnerCsv, syntheticSpendCsv } from "../packages/core/src/index.ts";

const { values: a } = parseArgs({ options: { clicks: { type: "string", default: "4800" }, seed: { type: "string", default: "42" } } });
const d = synthetic({ seed: Number(a.seed), clicks: Number(a.clicks) });
mkdirSync("data/demo", { recursive: true });
writeFileSync("data/demo/clicks.csv", exportClicksCsv(d.clicks));
writeFileSync("data/demo/partner.csv", syntheticPartnerCsv(d.outcomes));
writeFileSync("data/demo/spend.csv", syntheticSpendCsv(d.spend));
console.log(`synthetic: ${d.clicks.length} clicks, ${d.outcomes.length} partner rows, ${d.spend.length} ads → data/demo/`);
execFileSync(process.execPath, ["--import", "tsx", "tools/loop.ts", "--clicks", "data/demo/clicks.csv", "--partner", "data/demo/partner.csv", "--spend", "data/demo/spend.csv", "--out", "reports/demo", "--today", "demo"], { stdio: "inherit" });
