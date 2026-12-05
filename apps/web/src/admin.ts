// The owner's dashboard. Live mode reads /api/admin/* with the admin token; demo mode builds the same
// DashboardData in the browser from synthetic data, so every screen can be tried before launch. Every
// number comes from @pc/core's buildDashboard: this file only lays it out.

import "./base.css";
import "./admin.css";
import {
  buildDashboard, DEFAULT_PLAN, DEFAULT_RULES, importPartner, importSpend, inr, lakh, META_URL_PARAMS, plan as makePlan, refit,
  synthetic, syntheticPartnerCsv, syntheticSpendCsv, validateRules,
  type DashboardData, type DashboardInput, type Metrics, type Outcome, type PlanInput, type RuleSet, type Spend, type Click, type RefitResult,
} from "@pc/core";
import { BRAND, esc, store } from "./api";
import { barChart, wireCharts } from "./chart";
import { markdown } from "./md";

const root = document.getElementById("root")!;
const TABS = ["Overview", "Ads", "Profiles", "Uploads", "Report", "Rules", "Settings"] as const;
type Tab = (typeof TABS)[number];

interface DemoState { clicks: Click[]; outcomes: Outcome[]; spend: Spend[]; rules: RuleSet; plan: PlanInput; refit?: RefitResult; history: { version: string; createdAt: string; active: boolean }[] }
const state: { mode: "demo" | "live" | "login"; tab: Tab; data?: DashboardData; inputs?: DashboardInput; demo?: DemoState; token?: string; message?: string; sort: { key: keyof Metrics | "name"; dir: 1 | -1 } } = {
  mode: "login", tab: (location.hash.slice(1) as Tab) || "Overview", sort: { key: "revenue", dir: -1 },
};
if (!TABS.includes(state.tab)) state.tab = "Overview";

const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`;
const money = (x: number) => (Number.isFinite(x) ? inr(x) : "—");
const roas = (r: Metrics) => (r.spend > 0 ? `${r.roas.toFixed(2)}×` : "—");

// ---------- data ----------

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(path, { ...init, headers: { ...(init.headers ?? {}), authorization: `Bearer ${state.token}` } });
  if (r.status === 401) { store.set("pc_admin", ""); state.token = undefined; state.mode = "login"; state.message = "That token was not accepted."; render(); throw new Error("401"); }
  const ct = r.headers.get("content-type") ?? "";
  const body = ct.includes("json") ? await r.json() : await r.text();
  if (!r.ok) throw new Error((body as { error?: string }).error ?? `HTTP ${r.status}`);
  return body as T;
}

function startDemo() {
  const d = synthetic({ seed: 42, clicks: 4800 });
  state.demo = { clicks: d.clicks, outcomes: d.outcomes, spend: d.spend, rules: DEFAULT_RULES, plan: { ...DEFAULT_PLAN }, history: [{ version: DEFAULT_RULES.version, createdAt: new Date().toISOString(), active: true }] };
  state.mode = "demo";
  recomputeDemo();
}

function recomputeDemo() {
  const s = state.demo!;
  state.data = buildDashboard({
    clicks: s.clicks, outcomes: s.outcomes, spend: s.spend, rules: s.rules, plan: makePlan(s.plan, s.rules), refit: s.refit,
    rulesHistory: s.history, settings: { PARTNER_URL: false, ADMIN_TOKEN: false, META_PIXEL_ID: false, META_CAPI_TOKEN: false },
    capiPending: s.outcomes.filter((o) => o.stage === "disbursed").length,
  });
}

// Live mode fetches the raw inputs and runs core here, in the browser: the Worker only reads D1, which keeps it
// inside Cloudflare's free-plan CPU limit however many clicks there are. A Worker without /inputs (an older
// deploy) still serves the computed dashboard.
async function loadLive() {
  try {
    state.inputs = await api<DashboardInput>("/api/admin/inputs");
    state.data = buildDashboard({ ...state.inputs, generatedAt: new Date().toISOString() });
  } catch (e) {
    if (!/no such admin route/.test(String(e))) throw e;
    state.inputs = undefined;
    state.data = await api<DashboardData>("/api/admin/dashboard");
  }
  state.mode = "live";
}

const postJson = (path: string, body: unknown) => api(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

async function hasApi(): Promise<boolean> {
  try { const r = await fetch("/api/config"); return r.ok && (r.headers.get("content-type") ?? "").includes("json"); } catch { return false; }
}

// ---------- layout ----------

function render() {
  if (state.mode === "login") return renderLogin();
  const d = state.data!;
  root.innerHTML = `
    ${state.mode === "demo" ? `<div class="ribbon">Demo data: ${d.totals.clicks.toLocaleString("en-IN")} synthetic clicks. Nothing here is real, and nothing you do is saved.</div>` : ""}
    <header class="ahead">
      <div class="atitle"><span class="mark" aria-hidden="true"></span><strong>${esc(BRAND)}</strong><span class="sep">/</span>Dashboard</div>
      <div class="ameta">${state.mode === "live" ? `<span>Live · updated ${esc(d.generatedAt.slice(0, 16).replace("T", " "))} UTC</span> <button type="button" class="btn ghost" data-act="refresh">Refresh</button> <button type="button" class="btn ghost" data-act="logout">Sign out</button>` : `<button type="button" class="btn ghost" data-act="logout">Use a token</button>`}</div>
    </header>
    <nav class="tabs" role="tablist" aria-label="Sections">${TABS.map((t) => `<button type="button" role="tab" id="tab-${t}" aria-controls="panel" aria-selected="${t === state.tab}" tabindex="${t === state.tab ? 0 : -1}" data-tab="${t}">${t}</button>`).join("")}</nav>
    ${state.message ? `<p class="flash" role="status">${esc(state.message)}</p>` : ""}
    <main id="panel" role="tabpanel" aria-labelledby="tab-${state.tab}" class="panel">${panel(state.tab, d)}</main>`;
  root.dataset.ready = "1";
  wireCharts(root);
}

function renderLogin() {
  root.innerHTML = `<main class="login">
    <h1><span class="mark" aria-hidden="true"></span> ${esc(BRAND)} dashboard</h1>
    <form id="login" class="card">
      <label for="tok">Admin token</label>
      <input id="tok" name="tok" type="password" autocomplete="current-password" required />
      <button class="btn" type="submit">Open</button>
      ${state.message ? `<p class="err" role="alert">${esc(state.message)}</p>` : ""}
    </form>
    <p>or <button type="button" class="btn ghost" data-act="demo">explore with demo data</button></p>
  </main>`;
  root.dataset.ready = "1";
}

function panel(tab: Tab, d: DashboardData): string {
  switch (tab) {
    case "Overview": return overview(d);
    case "Ads": return ads(d);
    case "Profiles": return profiles(d);
    case "Uploads": return uploads();
    case "Report": return `<div class="row"><button type="button" class="btn ghost" data-act="copy-report">Copy markdown</button>${state.mode === "live" ? `<button type="button" class="btn ghost" data-act="rebuild-report">Rebuild and store now</button>` : ""}</div><article class="md card">${markdown(d.report)}</article>`;
    case "Rules": return rules(d);
    case "Settings": return settings(d);
  }
}

function tile(label: string, value: string, target: string, share: number, good: boolean | null) {
  const w = Math.max(0, Math.min(1, share));
  return `<div class="tile"><div class="tl">${esc(label)}</div><div class="tv">${esc(value)}</div>
    <div class="meter" aria-hidden="true"><span style="width:${w * 100}%"></span></div>
    <div class="tt">${esc(target)}${good === null ? "" : good ? ` <span class="badge good">on track</span>` : ` <span class="badge watch">behind</span>`}</div></div>`;
}

function overview(d: DashboardData): string {
  const p = d.pace, pl = d.plan, t = d.totals;
  const steps: [string, number][] = [["Clicks", t.clicks], ["Finished the check", t.completed + t.direct], ["Reached the partner", t.handedOff], ["Started an application", t.started], ["Got an offer", t.offers], ["Disbursed", t.disbursals]];
  const top = Math.max(1, steps[0][1]);
  const arms = d.arms.map((a) => `<tr><td>${a.key === "page" ? "Check page" : "Direct link (control)"}</td><td class="num">${a.clicks}</td><td class="num">${a.handedOff}</td><td class="num">${a.disbursals}</td><td class="num">${pct(a.disbursalRate, 2)}</td><td class="num">${money(a.revenuePerClick)}</td></tr>`).join("");
  return `
  <section class="tiles">
    ${tile("Spend", money(p.spend), `of ${money(pl.budget)} budget`, p.spendShare, null)}
    ${tile("Revenue", money(p.revenue), `of ${money(pl.revenueTarget)} target`, p.revenueShare, p.spend > 0 ? p.onTrack : null)}
    ${tile("Disbursals", String(p.disbursals), `of ${pl.disbursalsNeeded} needed`, p.disbursals / Math.max(1, pl.disbursalsNeeded), null)}
    ${tile("ROAS", p.spend > 0 ? `${p.roas.toFixed(2)}×` : "—", `target ${pl.targetRoas.toFixed(1)}×`, p.roas / Math.max(0.01, pl.targetRoas), p.spend > 0 ? p.roas >= pl.targetRoas : null)}
  </section>
  <p class="lede">${p.spend > 0 ? `At this rate the full ${esc(lakh(pl.budget))} budget returns <strong>${esc(money(p.projectedRevenue))}</strong>, ${p.onTrack ? "on track for" : "short of"} the ${esc(lakh(pl.revenueTarget))} target.` : "No spend matched yet. Upload the Meta export under Uploads."} A disbursal may cost up to ${money(pl.maxCostPerDisbursal)}; it costs ${money(t.costPerDisbursal)}.</p>
  <section class="card"><h2>Funnel</h2>
    <ol class="funnel">${steps.map(([label, n], i) => `<li><span class="fl">${esc(label)}</span><span class="fb"><span style="width:${(n / top) * 100}%"></span></span><span class="fn">${n.toLocaleString("en-IN")}${i ? ` <small>${pct(n / Math.max(1, steps[i - 1][1]), 0)}</small>` : ""}</span></li>`).join("")}</ol>
    <p class="note">Percentages are of the step before. Direct-link clicks count as finished, since they skip the check.</p></section>
  <section class="charts">
    ${barChart("Clicks per day", d.days.map((x) => ({ key: x.key, value: x.clicks, label: `${x.clicks} clicks` })), (v) => String(Math.round(v)))}
    ${barChart("Revenue per day (by click date)", d.days.map((x) => ({ key: x.key, value: x.revenue, label: money(x.revenue) })), (v) => (v >= 1000 ? `₹${Math.round(v / 1000)}k` : `₹${Math.round(v)}`))}
  </section>
  <section class="card"><h2>Check page against the direct link</h2>
    <div class="tablewrap" tabindex="0"><table><thead><tr><th>Arm</th><th class="num">Clicks</th><th class="num">Reached partner</th><th class="num">Disb.</th><th class="num">Disb./click</th><th class="num">Revenue/click</th></tr></thead><tbody>${arms}</tbody></table></div>
    <p class="note">The page earns its place if its revenue per click beats the direct link's. Read it after 300+ direct clicks.</p></section>`;
}

function ads(d: DashboardData): string {
  const cols: [keyof Metrics | "name", string, (r: DashboardData["ads"][number]) => string][] = [
    ["name", "Ad", (r) => `<span class="adname">${esc(r.name)}</span>`],
    ["clicks", "Clicks", (r) => String(r.clicks)], ["spend", "Spend", (r) => money(r.spend)], ["handedOff", "Reached partner", (r) => String(r.handedOff)],
    ["offers", "Offers", (r) => String(r.offers)], ["disbursals", "Disb.", (r) => String(r.disbursals)], ["revenue", "Revenue", (r) => money(r.revenue)],
    ["roas", "ROAS", roas], ["revenuePerClick", "Rev/click", (r) => money(r.revenuePerClick)], ["costPerDisbursal", "Cost/disb.", (r) => money(r.costPerDisbursal)],
  ];
  const { key, dir } = state.sort;
  const rows = [...d.ads].sort((a, b) => {
    const x = key === "name" ? a.name.localeCompare(b.name) : (a[key] as number) - (b[key] as number);
    return x * dir;
  });
  const badge = (a: string) => `<span class="badge ${a === "scale" ? "good" : a === "pause" ? "bad" : a === "learning" ? "info" : ""}">${a}</span>`;
  return `<section class="card"><h2>Ads</h2>
    <p class="note">Rules: pause at ₹1,500 spend with no offer; judge nothing under 300 clicks; scale +20% at ROAS ≥ 1.3× target; pause under half the target after 600 clicks.</p>
    <div class="tablewrap" tabindex="0"><table class="sortable"><thead><tr>${cols.map(([k, label]) => `<th class="${k === "name" ? "" : "num"}" aria-sort="${k === key ? (dir === 1 ? "ascending" : "descending") : "none"}"><button type="button" data-sort="${k}">${label}${k === key ? (dir === 1 ? " ↑" : " ↓") : ""}</button></th>`).join("")}<th>Action</th></tr></thead>
    <tbody>${rows.map((r) => `<tr>${cols.map(([k, , f]) => `<td class="${k === "name" ? "" : "num"}">${f(r)}</td>`).join("")}<td class="act">${badge(r.advice.action)} <span class="why">${esc(r.advice.why)}</span></td></tr>`).join("")}</tbody></table></div></section>`;
}

const BUCKET_LABEL: Record<string, string> = {
  "track:on": "Credit: never late", "track:ntc": "Credit: never borrowed", "track:late1": "Credit: late 1–2 times", "track:late3": "Credit: late 3+ times",
  "work:sal": "Work: salaried", "work:pro": "Work: professional", "work:bizF": "Work: business with GST/ITR", "work:bizI": "Work: business without GST/ITR", "work:none": "Work: not working",
  "income:0": "Income band 1 (lowest)", "income:1": "Income band 2", "income:2": "Income band 3", "income:3": "Income band 4", "income:4": "Income band 5 (highest)",
  "emi:0": "EMIs now: none", "emi:1": "EMIs now: under ₹5k", "emi:2": "EMIs now: ₹5–15k", "emi:3": "EMIs now: over ₹15k", "fits:1": "Ask fits the income", "fits:0": "Ask too big for the income",
};

function profiles(d: DashboardData): string {
  const base = d.totals.handedOff ? d.totals.disbursals / d.totals.handedOff : 0;
  const tierName: Record<string, string> = { A: "A (best)", B: "B", C: "C", X: "X (exit screen)", direct: "Direct link (no answers)", "(no answers)": "Left before finishing" };
  const tiers = d.tiers.map((r) => `<tr><td>${esc(tierName[r.key] ?? r.key)}</td><td class="num">${r.clicks}</td><td class="num">${r.handedOff}</td><td class="num">${r.offers}</td><td class="num">${r.disbursals}</td><td class="num">${pct(r.handedOff ? r.disbursals / r.handedOff : 0, 2)}</td></tr>`).join("");
  const buckets = d.buckets.map((r) => {
    const rate = r.handedOff ? r.disbursals / r.handedOff : 0;
    const lift = base ? rate / base : 0;
    return `<tr><td>${esc(BUCKET_LABEL[r.key] ?? r.key)}</td><td class="num">${r.clicks}</td><td class="num">${r.handedOff}</td><td class="num">${r.disbursals}</td><td class="num">${pct(rate, 2)}</td><td class="num"><span class="badge ${lift >= 1.2 ? "good" : lift <= 0.8 ? "watch" : ""}">${lift.toFixed(2)}×</span></td></tr>`;
  }).join("");
  return `<section class="card"><h2>Tiers</h2><div class="tablewrap" tabindex="0"><table><thead><tr><th>Tier</th><th class="num">Clicks</th><th class="num">Reached partner</th><th class="num">Offers</th><th class="num">Disb.</th><th class="num">Disb./hand-off</th></tr></thead><tbody>${tiers}</tbody></table></div>
    <p class="note">If the tiers do not rank in order (A above B above C), the weights need re-fitting: see Rules.</p></section>
    <section class="card"><h2>Answers</h2><div class="tablewrap" tabindex="0"><table><thead><tr><th>Answer</th><th class="num">Clicks</th><th class="num">Reached partner</th><th class="num">Disb.</th><th class="num">Disb./hand-off</th><th class="num">vs average</th></tr></thead><tbody>${buckets}</tbody></table></div>
    <p class="note">Average disbursal rate per hand-off: ${pct(base, 2)}. Only answers and outcomes are used here; no one is identifiable.</p></section>`;
}

function uploads(): string {
  const card = (kind: "partner" | "spend", title: string, help: string) => `<section class="card"><h2>${title}</h2><p class="note">${help}</p>
    <label class="file"><span>Choose CSV</span><input type="file" accept=".csv,text/csv" data-upload="${kind}" /></label>
    <div class="preview" id="pv-${kind}"></div>
    ${state.mode === "demo" ? `<p class="note"><button type="button" class="btn ghost" data-sample="${kind}">Download a sample file</button> to see the format.</p>` : ""}</section>`;
  return card("partner", "Partner report", "The partner's weekly lead report. It needs a sub_id column; status, amount, payout and date columns are found by name. Re-uploading the same file is safe.")
    + card("spend", "Meta spend", "Ads Manager → Reports → export CSV at ad level, month to date, with Ad ID, Ad name, Amount spent, Impressions and Link clicks. Each upload replaces the previous one.");
}

function rules(d: DashboardData): string {
  const r = d.rules;
  const pts = (o: Record<string, number | string>) => Object.entries(o).map(([k, v]) => `${k} ${v}`).join(" · ");
  const kv: [string, string][] = [
    ["Version", r.version], ["FOIR", `${pct(r.foirLow, 0)} under ${money(r.lowIncome)} income, else ${pct(r.foirHigh, 0)}`],
    ["Tenure", `${r.tenureLow} months under ${money(r.lowIncome)}, else ${r.tenureHigh}`], ["Assumed rate", `${pct(r.annualRate, 0)} a year`],
    ["Business income", `${pct(r.businessIncomeShare, 0)} of monthly bank credits`], ["Range shown", `${pct(r.rangeLowShare, 0)}–100% of the affordable amount`],
    ["Points: credit track", pts(r.points.track)], ["Points: work", pts(r.points.work)], ["Points: income band", r.points.incomeBand.join(" · ")],
    ["Points: EMI band", r.points.emiBand.join(" · ")], ["Points: ask fits", String(r.points.fits)], ["Tiers", `A ≥ ${r.tiers.A}, B ≥ ${r.tiers.B}, C below`],
    ["Direct-link share", pct(r.directShare, 0)], ["Payout", r.payout.mode === "percent" ? `${pct(r.payout.percent, 1)} of the disbursed amount` : `${money(r.payout.flat)} per disbursal`],
  ];
  const rf = d.refit;
  return `<section class="card"><h2>Rules in force</h2><dl class="kv">${kv.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl></section>
  <section class="card"><h2>Weekly re-fit</h2>
    ${rf ? `<ul>${rf.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>${rf.enough ? `<div class="tablewrap" tabindex="0"><table><thead><tr><th>Answer</th><th class="num">Hand-offs</th><th class="num">Disb.</th><th class="num">Smoothed rate</th><th class="num">Lift</th><th class="num">New points</th></tr></thead><tbody>${rf.buckets.map((b) => `<tr><td>${esc(BUCKET_LABEL[b.bucket] ?? b.bucket)}</td><td class="num">${b.n}</td><td class="num">${b.d}</td><td class="num">${pct(b.smoothed, 2)}</td><td class="num">${b.lift.toFixed(2)}</td><td class="num">${b.points}</td></tr>`).join("")}</tbody></table></div>
      <div class="row"><button type="button" class="btn" data-act="apply-refit">Apply the proposed rules</button></div>` : ""}` : `<p class="note">No re-fit yet. It runs every Monday; you can run it now.</p>`}
    <div class="row"><button type="button" class="btn ghost" data-act="run-refit">Run the re-fit now</button></div></section>
  <section class="card"><h2>History</h2><ul class="hist">${d.rulesHistory.map((h) => `<li><code>${esc(h.version)}</code> ${esc(h.createdAt.slice(0, 10))} ${h.active ? `<span class="badge good">active</span>` : state.mode === "live" ? `<button type="button" class="btn ghost" data-activate="${esc(h.version)}">Activate</button>` : ""}</li>`).join("")}</ul></section>
  <section class="card"><h2>Edit as JSON</h2><p class="note">For changes the form does not cover. Saving validates first and keeps the old version for roll-back.</p>
    <textarea id="rules-json" spellcheck="false" rows="14" aria-label="Rules JSON">${esc(JSON.stringify(r, null, 2))}</textarea>
    <div class="row"><button type="button" class="btn" data-act="save-rules">Validate and save</button></div></section>`;
}

function settings(d: DashboardData): string {
  const s = d.settings;
  const names: [string, string][] = [["PARTNER_URL", "Partner link (hand-offs go to the stand-in page without it)"], ["ADMIN_TOKEN", "Admin token"], ["META_PIXEL_ID", "Meta pixel id"], ["META_CAPI_TOKEN", "Conversions API token"]];
  const link = `${location.origin}/go?${META_URL_PARAMS}`;
  const p = d.plan;
  return `<section class="card"><h2>Configuration</h2><ul class="checks">${names.map(([k, label]) => `<li><span class="badge ${s[k] ? "good" : "watch"}">${s[k] ? "set" : "not set"}</span> <code>${k}</code> ${esc(label)}</li>`).join("")}</ul>
    ${state.mode === "demo" ? `<p class="note">Demo mode: nothing is configured. In production these are Cloudflare secrets; see docs/RUNBOOK.md.</p>` : ""}</section>
  <section class="card"><h2>The ad link</h2><p class="note">Every ad's website URL is this. Meta fills the braces with the campaign, ad set and ad ids.</p>
    <code class="block">${esc(link)}</code><div class="row"><button type="button" class="btn ghost" data-copy="${esc(link)}">Copy</button></div></section>
  <section class="card"><h2>The month's plan</h2>
    <form id="plan" class="form">
      ${([["budget", "Ad budget (₹)"], ["revenueTarget", "Revenue target (₹)"], ["avgTicket", "Average loan (₹)"], ["cpc", "Expected cost per click (₹)"], ["days", "Days"]] as const).map(([k, label]) => `<label>${label}<input name="${k}" type="number" min="1" step="any" value="${p[k]}" required /></label>`).join("")}
      <button class="btn" type="submit">Save plan</button>
    </form>
    <p class="note">${p.disbursalsNeeded} disbursals of ${money(p.payoutPerDisbursal)} each reach the target; at ${money(p.cpc)} a click the budget buys ${p.clicksBought.toLocaleString("en-IN")} clicks, so ${pct(p.disbursalRateNeeded, 2)} of clicks must disburse.</p></section>
  <section class="card"><h2>Meta conversions</h2><p>${d.capiPending} disbursal${d.capiPending === 1 ? "" : "s"} waiting to be sent to Meta.</p>
    ${state.mode === "live" ? `<div class="row"><button type="button" class="btn ghost" data-act="capi-push">Send now</button><button type="button" class="btn ghost" data-act="export">Export clicks CSV</button></div>` : ""}</section>`;
}

// ---------- actions ----------

function flash(msg: string) { state.message = msg; render(); setTimeout(() => { if (state.message === msg) { state.message = undefined; render(); } }, 6000); }

function download(name: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function previewHtml(kind: string, r: { rows: unknown[] | number; skipped: { line: number; reason: string }[]; columns: Record<string, string | undefined> }, csv: string) {
  const n = typeof r.rows === "number" ? r.rows : r.rows.length;
  return `<dl class="kv small">${Object.entries(r.columns).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v ? `<code>${esc(v)}</code>` : `<span class="badge watch">not found</span>`}</dd>`).join("")}</dl>
    <p>${n} row${n === 1 ? "" : "s"} readable, ${r.skipped.length} skipped.</p>
    ${r.skipped.length ? `<ul class="skips">${r.skipped.slice(0, 5).map((s) => `<li>line ${s.line}: ${esc(s.reason)}</li>`).join("")}${r.skipped.length > 5 ? `<li>…and ${r.skipped.length - 5} more</li>` : ""}</ul>` : ""}
    ${n ? `<button type="button" class="btn" data-import="${kind}">Import ${n} rows</button>` : ""}
    <textarea hidden data-csv="${kind}">${esc(csv)}</textarea>`;
}

root.addEventListener("click", async (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-tab],[data-act],[data-sort],[data-import],[data-sample],[data-copy],[data-activate]");
  if (!el) return;
  try {
    if (el.dataset.tab) { state.tab = el.dataset.tab as Tab; history.replaceState(null, "", `#${state.tab}`); state.message = undefined; render(); document.getElementById(`tab-${state.tab}`)?.focus(); return; }
    if (el.dataset.sort) { const k = el.dataset.sort as typeof state.sort.key; state.sort = { key: k, dir: state.sort.key === k ? (-state.sort.dir as 1 | -1) : k === "name" ? 1 : -1 }; render(); return; }
    if (el.dataset.copy) { await navigator.clipboard?.writeText(el.dataset.copy); flash("Copied."); return; }
    if (el.dataset.sample) {
      const s = state.demo!;
      if (el.dataset.sample === "partner") download("sample-partner-report.csv", syntheticPartnerCsv(s.outcomes));
      else download("sample-meta-spend.csv", syntheticSpendCsv(s.spend));
      return;
    }
    if (el.dataset.import) {
      const kind = el.dataset.import as "partner" | "spend";
      const csv = (root.querySelector<HTMLTextAreaElement>(`textarea[data-csv="${kind}"]`)!).value;
      if (state.mode === "demo") {
        const s = state.demo!;
        if (kind === "partner") { const r = importPartner(csv, s.rules); const by = new Map(s.outcomes.map((o) => [o.subId, o])); for (const o of r.rows) by.set(o.subId, o); s.outcomes = [...by.values()]; }
        else s.spend = importSpend(csv).rows;
        recomputeDemo(); flash("Imported into the demo (not saved).");
      } else {
        const r = await api<{ rows: number; matched?: number; unmatched?: number; queued?: number }>(`/api/admin/upload/${kind}`, { method: "POST", headers: { "content-type": "text/csv" }, body: csv });
        await loadLive();
        flash(kind === "partner" ? `Imported ${r.rows} rows: ${r.matched ?? 0} matched a click, ${r.unmatched ?? 0} did not, ${r.queued ?? 0} disbursals queued for Meta.` : `Imported ${r.rows} spend rows.`);
      }
      return;
    }
    if (el.dataset.activate) { await api("/api/admin/rules/activate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ version: el.dataset.activate }) }); await loadLive(); flash(`Activated ${el.dataset.activate}.`); return; }
    switch (el.dataset.act) {
      case "demo": startDemo(); render(); return;
      case "logout": store.set("pc_admin", ""); state.token = undefined; state.mode = "login"; state.message = undefined; render(); return;
      case "refresh": await loadLive(); flash("Refreshed."); return;
      case "copy-report": await navigator.clipboard?.writeText(state.data!.report); flash("Report copied as markdown."); return;
      case "rebuild-report":
        await loadLive();
        await (state.inputs ? postJson("/api/admin/report", { markdown: state.data!.report }) : api("/api/admin/report", { method: "POST" }));
        flash("Report rebuilt and stored."); return;
      case "run-refit":
        if (state.mode === "demo") { const s = state.demo!; s.refit = refit(s.clicks, s.outcomes, s.rules); recomputeDemo(); flash("Re-fit run on the demo data."); }
        else {
          await loadLive();
          const i = state.inputs;
          await (i ? postJson("/api/admin/refit", { proposal: refit(i.clicks, i.outcomes, i.rules, { today: new Date().toISOString().slice(0, 10) }) }) : api("/api/admin/refit", { method: "POST" }));
          await loadLive(); flash("Re-fit stored as a proposal.");
        }
        return;
      case "apply-refit": {
        const proposed = state.data!.refit!.proposed;
        if (state.mode === "demo") { const s = state.demo!; s.history = s.history.map((h) => ({ ...h, active: false })).concat([{ version: proposed.version, createdAt: new Date().toISOString(), active: true }]); s.rules = proposed; s.refit = undefined; recomputeDemo(); flash(`Applied ${proposed.version} to the demo.`); }
        else { await api("/api/admin/rules", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ rules: proposed, note: "weekly re-fit" }) }); await loadLive(); flash(`Activated ${proposed.version}.`); }
        return;
      }
      case "save-rules": {
        let next: RuleSet;
        try { next = JSON.parse((document.getElementById("rules-json") as HTMLTextAreaElement).value); } catch { flash("That is not valid JSON."); return; }
        const errs = validateRules(next);
        if (errs.length) { flash(`Not saved: ${errs.join("; ")}`); return; }
        if (state.mode === "demo") { const s = state.demo!; s.history = s.history.map((h) => ({ ...h, active: false })).concat([{ version: next.version, createdAt: new Date().toISOString(), active: true }]); s.rules = next; recomputeDemo(); flash("Saved to the demo."); }
        else { await api("/api/admin/rules", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ rules: next }) }); await loadLive(); flash(`Saved and activated ${next.version}.`); }
        return;
      }
      case "capi-push": { const r = await api<{ sent: number; failed: number; pending: number }>("/api/admin/capi/push", { method: "POST" }); await loadLive(); flash(`Sent ${r.sent}, failed ${r.failed}, still pending ${r.pending}.`); return; }
      case "export": download("clicks.csv", await api<string>("/api/admin/export.csv")); return;
    }
  } catch (err) {
    if ((err as Error).message !== "401") flash(`Something went wrong: ${(err as Error).message}`);
  }
});

root.addEventListener("keydown", (e) => {
  const tab = (e.target as HTMLElement).closest<HTMLElement>("[role=tab]");
  if (!tab || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
  const i = TABS.indexOf(state.tab) + (e.key === "ArrowRight" ? 1 : -1);
  state.tab = TABS[(i + TABS.length) % TABS.length];
  render();
  document.getElementById(`tab-${state.tab}`)?.focus();
});

root.addEventListener("change", async (e) => {
  const input = e.target as HTMLInputElement;
  const kind = input.dataset.upload as "partner" | "spend" | undefined;
  if (!kind || !input.files?.[0]) return;
  const csv = await input.files[0].text();
  const box = document.getElementById(`pv-${kind}`)!;
  try {
    if (state.mode === "demo") box.innerHTML = previewHtml(kind, kind === "partner" ? importPartner(csv, state.demo!.rules) : importSpend(csv), csv);
    else box.innerHTML = previewHtml(kind, await api("/api/admin/preview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, csv }) }), csv);
  } catch (err) { if ((err as Error).message !== "401") flash(`Could not read that file: ${(err as Error).message}`); }
});

root.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target as HTMLFormElement;
  if (f.id === "login") {
    state.token = (f.elements.namedItem("tok") as HTMLInputElement).value.trim();
    store.set("pc_admin", state.token);
    try { state.message = undefined; await loadLive(); render(); } catch (err) { if ((err as Error).message !== "401") { state.mode = "login"; state.message = `Could not load: ${(err as Error).message}`; render(); } }
  }
  if (f.id === "plan") {
    const v = Object.fromEntries([...new FormData(f).entries()].map(([k, x]) => [k, Number(x)])) as unknown as PlanInput;
    try {
      if (state.mode === "demo") { state.demo!.plan = v; recomputeDemo(); flash("Plan updated in the demo."); }
      else { await api("/api/admin/settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ plan: v }) }); await loadLive(); flash("Plan saved."); }
    } catch (err) { if ((err as Error).message !== "401") flash(`Not saved: ${(err as Error).message}`); }
  }
});

(async () => {
  const live = await hasApi();
  const saved = store.get("pc_admin");
  if (!live) { startDemo(); render(); return; }
  if (saved) { state.token = saved; try { await loadLive(); } catch { state.mode = "login"; } }
  render();
})();
