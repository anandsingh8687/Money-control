// Walks the built site in a real browser: every branch of the check page at phone and desktop widths, the
// legal pages and the dashboard. Fails on a console error, horizontal scroll, clipped text, a tap target under
// 44 px, a missing disclosure or a banned claim. Screenshots land in apps/web/e2e/out/ (git-ignored).
//
//   npm run test:e2e            (builds first)
//   node --import tsx apps/web/e2e/run.ts [--only check|admin|legal]

import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { bannedIn } from "../../../packages/core/src/copy.ts";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright") as typeof import("playwright");
const DIST = fileURLToPath(new URL("../dist/", import.meta.url));
const OUT = fileURLToPath(new URL("./out/", import.meta.url));
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : "";
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".txt": "text/plain", ".json": "application/json" };

const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
  if (path.startsWith("/api/") || path.startsWith("/go")) { res.writeHead(404, { "content-type": "text/plain" }); res.end("no api in e2e"); return; }
  const file = normalize(join(DIST, path.endsWith("/") ? path + "index.html" : path));
  if (!file.startsWith(DIST)) { res.writeHead(403); res.end(); return; }
  try { const body = await readFile(file); res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }); res.end(body); }
  catch { res.writeHead(404); res.end("not found"); }
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;

const failures: string[] = [];
const fail = (where: string, msg: string) => { failures.push(`${where}: ${msg}`); console.error(`  ✗ ${where}: ${msg}`); };
let shots = 0;

const browser = await chromium.launch();
await mkdir(OUT, { recursive: true });

type Page = import("playwright").Page;

async function newPage(width: number, height = 844) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: width < 700, hasTouch: width < 700 });
  const page = await ctx.newPage();
  // a 404 on /api/* is how the page learns it is in demo mode; any other failed request is a bug
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) fail(`console@${width}`, m.text()); });
  page.on("response", (r) => { if (r.status() >= 400 && !/\/api\//.test(r.url())) fail(`http@${width}`, `${r.status()} ${r.url()}`); });
  page.on("pageerror", (e) => fail(`pageerror@${width}`, e.message));
  return page;
}

/** Layout and content checks on whatever the page shows now. */
async function audit(page: Page, where: string, opts: { disclosure?: boolean; claims?: boolean } = {}) {
  const r = await page.evaluate(() => {
    const out: string[] = [];
    const W = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > W + 1) out.push(`horizontal scroll: ${document.documentElement.scrollWidth} > ${W}`);
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || el.closest("[hidden]")) continue;
      const b = el.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) continue;
      const inScroller = (() => { for (let p = el.parentElement; p; p = p.parentElement) if (/(auto|scroll)/.test(getComputedStyle(p).overflowX) && p !== document.documentElement && p !== document.body) return true; return false; })();
      if (b.right > W + 1 && cs.position !== "fixed" && !inScroller) out.push(`outside viewport: <${el.tagName.toLowerCase()} class="${el.className}"> right=${Math.round(b.right)}`);
      const clips = /(hidden|clip)/.test(cs.overflowX) && !/(auto|scroll)/.test(cs.overflowX);
      if (clips && el.scrollWidth > el.clientWidth + 1 && el.textContent?.trim()) out.push(`clipped text in <${el.tagName.toLowerCase()} class="${el.className}">`);
      if (el.children.length === 0 && (el.textContent ?? "").trim().length > 12 && b.width < 40) out.push(`text crushed into ${Math.round(b.width)}px: "${el.textContent!.trim().slice(0, 30)}"`);
      const interactive = el.matches("button, a[href], [role=button]") && !el.closest(".prose, .md, table, .legal-inline");
      if (interactive && (b.height < 44 || b.width < 44)) out.push(`tap target ${Math.round(b.width)}×${Math.round(b.height)}: "${(el.textContent ?? "").trim().slice(0, 30)}"`);
    }
    return { problems: out, text: document.body.innerText, foot: document.getElementById("foot")?.innerText ?? "" };
  });
  for (const p of r.problems) fail(where, p);
  if (opts.claims !== false) for (const line of r.text.split("\n")) for (const hit of bannedIn(line)) fail(where, `banned claim /${hit}/ in "${line.slice(0, 60)}"`);
  if (opts.disclosure !== false && !/not a lender|lender nahi/.test(r.foot)) fail(where, "disclosure missing from the footer");
}

async function shot(page: Page, name: string) { shots++; await page.screenshot({ path: `${OUT}${name}.png`, fullPage: true }); }
const tap = async (page: Page, label: string | RegExp) => page.getByRole("button", { name: label, exact: typeof label === "string" }).first().click();

async function checkFlows(width: number) {
  const tag = `check@${width}`;
  // 1. A clean salaried profile: result with range, EMI, a CTA to the partner stand-in
  let page = await newPage(width);
  await page.goto(base + "?utm_source=meta&utm_content=120200000000000&fbclid=IwAR_test");
  await page.waitForSelector(".opt");
  await audit(page, `${tag} q1`); await shot(page, `${width}-1-amount`);
  await tap(page, "₹1 lakh");
  await audit(page, `${tag} q2`); await shot(page, `${width}-2-work`);
  await tap(page, /Naukri/);
  await audit(page, `${tag} q3`);
  if (!(await page.getByText("haath mein kitni salary").count())) fail(tag, "salaried income question not shown");
  await shot(page, `${width}-3-income`);
  await tap(page, "₹25–50 hazaar");
  await audit(page, `${tag} q4`); await shot(page, `${width}-4-track`);
  await tap(page, "Kabhi late nahi");
  await tap(page, "Koi nahi");
  await page.waitForSelector(".result");
  await audit(page, `${tag} result`); await shot(page, `${width}-5-result`);
  const range = await page.locator(".range").innerText();
  if (!/₹2.*lakh – ₹3.*lakh/.test(range)) fail(tag, `unexpected range "${range}"`);
  if (!(await page.getByText("andaaza").count())) fail(tag, "estimate label missing");
  const href = await page.locator(".cta").getAttribute("href");
  if (!/^partner-demo\.html\?sid=pc_[0-9a-z]{10}$/.test(href ?? "")) fail(tag, `CTA href ${href}`);
  const events = await page.locator("#ev-n").innerText();
  if (events !== "3") fail(tag, `expected 3 demo events (PageView, BridgeStart, Result), saw ${events}`);
  await page.locator(".cta").click();
  await page.waitForURL(/partner-demo/);
  if (!/pc_[0-9a-z]{10}/.test(await page.locator("#sid").innerText())) fail(tag, "partner stand-in did not receive the sid");
  await audit(page, `${tag} partner`); await shot(page, `${width}-6-partner`);
  await page.context().close();

  // 2. An exit (late 3+ times) sees the kind screen and may still continue
  page = await newPage(width);
  await page.goto(base);
  await page.waitForSelector(".opt");
  await tap(page, "₹50,000"); await tap(page, /Naukri/); await tap(page, "₹25–50 hazaar");
  await tap(page, "3 ya zyada baar"); await tap(page, "Koi nahi");
  await page.waitForSelector(".exit");
  await audit(page, `${tag} exit`); await shot(page, `${width}-7-exit`);
  if ((await page.locator(".steps li").count()) < 2) fail(tag, "exit steps missing");
  if (!(await page.getByText("Fir bhi aage badhna hai").count())) fail(tag, "continue-anyway link missing");
  // back to the start keeps working
  await tap(page, "Dobara check karein");
  await page.waitForSelector(".opt");
  await page.context().close();

  // 3. An ask that does not fit: a smaller starting amount, in English, through the business branch
  page = await newPage(width);
  await page.goto(base + "?lang=en");
  await page.waitForSelector(".opt");
  await tap(page, "₹8 lakh"); await tap(page, /Business — have GST/);
  if (!(await page.getByText("comes into your bank account").count())) fail(tag, "business income question not shown");
  await tap(page, "₹50,000–1.5 lakh");
  await tap(page, "Never had a loan or card"); await tap(page, "Under ₹5,000");
  await page.waitForSelector(".result");
  await audit(page, `${tag} no-fit`); await shot(page, `${width}-8-nofit-en`);
  if (!(await page.locator(".fit.watch").count())) fail(tag, "no-fit warning missing");
  if (!/Start with ₹/.test(await page.locator(".fit").innerText())) fail(tag, "no smaller starting amount suggested");
  // the back button returns to the previous question with the answer kept
  await page.getByRole("button", { name: "Check again" }).click();
  await tap(page, "₹30,000");
  await page.getByRole("button", { name: /Back/ }).click();
  if (!(await page.locator(".opt.on").count())) fail(tag, "back did not keep the chosen amount");
  // the language switch persists
  await page.getByRole("button", { name: /हिंदी/ }).click();
  if (!(await page.getByText("Kitna loan chahiye?").count())) fail(tag, "language switch failed");
  await page.context().close();
}

async function legal(width: number) {
  for (const p of ["privacy.html", "terms.html"]) {
    const page = await newPage(width);
    await page.goto(base + p);
    await page.waitForSelector("#foot .disc");
    await audit(page, `${p}@${width}`);
    await shot(page, `${width}-${p.replace(".html", "")}`);
    await page.context().close();
  }
}

async function admin(width: number) {
  const page = await newPage(width, 900);
  await page.goto(base + "admin.html");
  await page.waitForSelector("[data-ready]");
  for (const tab of ["Overview", "Ads", "Profiles", "Uploads", "Report", "Rules", "Settings"]) {
    await page.getByRole("tab", { name: tab, exact: true }).click();
    await page.waitForTimeout(50);
    await audit(page, `admin ${tab}@${width}`, { disclosure: false, claims: false }); // internal screen: no customer sees it
    await shot(page, `${width}-admin-${tab.toLowerCase()}`);
  }
  await page.context().close();
}

try {
  for (const w of [320, 390, 1280]) {
    if (!only || only === "check") await checkFlows(w);
    if (!only || only === "legal") await legal(w);
    if (!only || only === "admin") await admin(w);
  }
} finally {
  await browser.close();
  server.close();
}
console.log(`e2e: ${shots} screenshots in ${OUT}`);
if (failures.length) { console.error(`\ne2e: ${failures.length} failure(s)`); process.exit(1); }
console.log("e2e: all checks passed");
