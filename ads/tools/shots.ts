// The phone beat in every ad is the real check page, not a mock-up. This walks the built page through each
// ad's answers in a phone-sized browser and saves three screens per flow (the amount question, the income
// question, the result) with the box of the option tapped, so the scene can draw the tap where it really is.
//
//   npm run build -w apps/web && node --import tsx ads/tools/shots.ts
//
// Output: ads/out/shots/<flow>-{0,1,2}.png and ads/out/shots/shots.json. The page runs with a stubbed config
// (no API, no pixel), so the test ribbon of demo mode is not on screen.

import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_RULES } from "../../packages/core/src/index.ts";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright") as typeof import("playwright");
const DIST = fileURLToPath(new URL("../../apps/web/dist/", import.meta.url));
const OUT = fileURLToPath(new URL("../out/shots/", import.meta.url));
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json" };

// amount, work, income band, repayment record, current EMI: the labels the page shows
type Step = string | RegExp;
const FLOWS: Record<string, Step[]> = {
  sal1L: ["₹1 lakh", /Naukri/, "₹25–50 hazaar", "Kabhi late nahi", "Koi nahi"],
  sal50k: ["₹50,000", /Naukri/, "₹15–25 hazaar", "Kabhi late nahi", "₹5,000 se kam"],
  sal2L: ["₹2 lakh", /Naukri/, "₹25–50 hazaar", "Kabhi late nahi", "Koi nahi"],
  sal5L: ["₹5 lakh", /Naukri/, "₹25–50 hazaar", "Kabhi late nahi", "Koi nahi"],
  biz2L: ["₹2 lakh", /GST ya ITR hai/, "₹1.5–5 lakh", "Kabhi late nahi", "Koi nahi"],
  biz5L: ["₹5 lakh", /GST ya ITR hai/, "₹50 hazaar–1.5 lakh", "Kabhi late nahi", "Koi nahi"],
};

const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
  if (path === "/api/config") { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ brand: "", pixelId: null, rules: DEFAULT_RULES, rulesVersion: DEFAULT_RULES.version })); return; }
  if (path.startsWith("/api/")) { res.writeHead(200, { "content-type": "application/json" }); res.end("{\"ok\":true}"); return; }
  const file = normalize(join(DIST, path.endsWith("/") ? path + "index.html" : path));
  if (!file.startsWith(DIST)) { res.writeHead(403); res.end(); return; }
  try { const body = await readFile(file); res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch();
type Box = { x: number; y: number; w: number; h: number };
const meta: Record<string, { taps: (Box | null)[]; range: Box | null; result: string }> = {};
for (const [flow, steps] of Object.entries(FLOWS)) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(base);
  await page.waitForSelector(".opt");
  const btn = (s: Step) => page.getByRole("button", { name: s, exact: typeof s === "string" }).first();
  const box = async (s: Step): Promise<Box | null> => { const b = await btn(s).boundingBox(); return b && { x: b.x / 390, y: b.y / 844, w: b.width / 390, h: b.height / 844 }; };
  const taps: (Box | null)[] = [];
  // screen 0: the amount question, and where the amount is
  taps.push(await box(steps[0]));
  await page.screenshot({ path: `${OUT}${flow}-0.png` });
  await btn(steps[0]).click(); await btn(steps[1]).click();
  // screen 1: the income question
  await page.waitForTimeout(150);
  taps.push(await box(steps[2]));
  await page.screenshot({ path: `${OUT}${flow}-1.png` });
  for (const s of steps.slice(2)) await btn(s).click();
  await page.waitForSelector(".result");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(250);
  taps.push(null);
  await page.screenshot({ path: `${OUT}${flow}-2.png` });
  const r = await page.locator(".range").boundingBox();
  const range = r && { x: r.x / 390, y: r.y / 844, w: r.width / 390, h: r.height / 844 };
  meta[flow] = { taps, range, result: (await page.locator(".result").innerText()).split("\n").slice(0, 6).join(" | ") };
  console.log(flow, meta[flow].result);
  await ctx.close();
}
await writeFile(`${OUT}shots.json`, JSON.stringify(meta, null, 1));
await browser.close();
server.close();
