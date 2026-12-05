// The check page: four screens of taps, a result, and the hand-off. Every number comes from @pc/core with the
// rules the server serves, so what the visitor sees is what the server records.

import "./base.css";
import "./check.css";
import { assess, bandsFor, COPY, inr, isBusiness, isSubId, lakh, newEventId, newSubId, readLanding, type Answers, type Lang, type RuleSet } from "@pc/core";
import { cookie, demoEvents, esc, loadConfig, sendEvent, store, type Config } from "./api";
import { pixelEvent, pixelInit } from "./pixel";
import { footer } from "./footer";

const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
const app = $("#app");
const STEPS = 4;

let cfg: Config;
let rules: RuleSet;
let lang: Lang = new URLSearchParams(location.search).get("lang") === "en" ? "en" : (store.getLocal("pc_lang") as Lang) || "hi";
let step = 0;
let started = false;
let resultSent = false;
const a: Partial<Answers> = {};
const landing = readLanding(location.search);
const sid = (() => {
  const q = new URLSearchParams(location.search).get("sid");
  const s = isSubId(q) ? q! : store.get("pc_sid") ?? newSubId();
  store.set("pc_sid", s);
  return s;
})();

const t = () => COPY[lang];

/** PageView and BridgeStart: the pixel and the server get the same event id, so Meta counts it once. */
function event(name: "PageView" | "BridgeStart", extra: Record<string, unknown> = {}) {
  const eventId = newEventId(name, sid);
  pixelEvent(name, eventId);
  void sendEvent(cfg, { sid, name, eventId, url: location.href.split("#")[0], fbp: cookie("_fbp"), ...extra });
}

function firstTap() {
  if (started) return;
  started = true;
  event("BridgeStart");
}

function option(group: string, value: string | number, label: string, selected: boolean) {
  return `<button type="button" class="opt${selected ? " on" : ""}" data-g="${group}" data-v="${esc(value)}" aria-pressed="${selected}">${esc(label)}</button>`;
}

function head(q: string) {
  return `<div class="progress" role="progressbar" aria-valuemin="1" aria-valuemax="${STEPS}" aria-valuenow="${step + 1}" aria-label="${esc(t().stepOf(step + 1, STEPS))}"><span style="width:${((step + 1) / STEPS) * 100}%"></span></div>
  <div class="stepbar">${step > 0 ? `<button type="button" class="back" data-act="back">← ${esc(t().back)}</button>` : "<span></span>"}<span class="count">${esc(t().stepOf(step + 1, STEPS))}</span></div>
  <h1 class="q" tabindex="-1">${esc(q)}</h1>`;
}

function render() {
  document.documentElement.lang = lang === "hi" ? "hi-Latn" : "en";
  $("#lang").textContent = t().langSwitch;
  $("#foot").innerHTML = footer(lang);
  const c = t();
  let html = "";
  if (step === 0) {
    html = `${!started ? `<p class="hero">${esc(c.title)}</p><p class="sub">${esc(c.sub)}</p>` : ""}${head(c.q1)}
      <div class="grid two">${rules.amounts.map((m) => option("amount", m.value, lang === "hi" ? m.label : m.labelEn, a.amount === m.value)).join("")}</div>`;
  } else if (step === 1) {
    html = `${head(c.q2)}<div class="grid">${(["sal", "bizF", "bizI", "pro", "none"] as const).map((w) => option("work", w, c.work[w], a.work === w)).join("")}</div>`;
  } else if (step === 2) {
    const biz = isBusiness(a.work!);
    html = `${head(biz ? c.q3biz : c.q3sal)}<div class="grid">${bandsFor(a.work!, rules).map((b, i) => option("incomeBand", i, lang === "hi" ? b.label : b.labelEn, a.incomeBand === i)).join("")}</div>`;
  } else if (step === 3) {
    html = `${head(c.q4)}<div class="grid two">${(["on", "late1", "late3", "ntc"] as const).map((k) => option("track", k, c.track[k], a.track === k)).join("")}</div>
      <h2 class="q q2">${esc(c.q5)}</h2><div class="grid two">${rules.emiBands.map((b, i) => option("emiBand", i, lang === "hi" ? b.label : b.labelEn, a.emiBand === i)).join("")}</div>`;
  } else {
    html = result();
  }
  app.innerHTML = html;
}

function result(): string {
  const c = t();
  const ans = a as Answers;
  const s = assess(ans, rules);
  if (!resultSent) {
    resultSent = true;
    const eventId = newEventId("Qualified", sid);
    if (s.qualified) pixelEvent("Lead", eventId);
    void sendEvent(cfg, { sid, name: "Result", eventId, url: location.href.split("#")[0], fbp: cookie("_fbp"), answers: ans });
  }
  const askLabel = lakh(ans.amount);
  const tooSmall = s.affordable < rules.minLoan;
  if (s.tier === "X" || tooSmall) {
    const steps: string[] = [];
    if (ans.track === "late3") steps.push(c.exitSteps.late3);
    if (ans.work === "none") steps.push(c.exitSteps.none);
    if (ans.incomeBand === 0 || tooSmall) steps.push(c.exitSteps.lowIncome);
    steps.push(c.exitSteps.always);
    return `<section class="card exit" aria-labelledby="rt">
      <h1 id="rt" class="rtitle" tabindex="-1">${esc(c.exitTitle)}</h1>
      <p>${esc(tooSmall && s.tier !== "X" ? c.tooSmall : c.exitBody)}</p>
      <ol class="steps">${steps.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>
      <div class="actions">
        <button type="button" class="link" data-act="restart">${esc(c.restart)}</button>
        <a class="link quiet" href="${esc(outHref())}" data-act="out">${esc(c.exitContinue)} →</a>
      </div>
    </section>`;
  }
  const ready = isBusiness(ans.work) ? c.readyBiz : c.readySal;
  return `<section class="card result" aria-labelledby="rt">
    <div class="rhead"><h1 id="rt" class="rtitle" tabindex="-1">${esc(c.resultTitle)}</h1><span class="chip">${esc(c.estimate)}</span></div>
    <p class="range"><span>${esc(lakh(s.rangeLow))}</span> – <span>${esc(lakh(s.rangeHigh))}</span></p>
    <p class="note">${esc(c.rangeNote(s.tenureMonths))}</p>
    <div class="fit ${s.fits ? "good" : "watch"}">
      <p class="emi">${esc(c.emiLine(askLabel, inr(s.emiForAsk), s.tenureMonths))}</p>
      <p>${esc(s.fits ? c.fitsYes : c.fitsNo(askLabel, lakh(s.suggestion ?? s.affordable)))}</p>
    </div>
    <h2 class="ready">${esc(c.readyTitle)}</h2>
    <ul class="readylist">${ready.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
    <a class="cta" href="${esc(outHref())}" data-act="out">${esc(c.cta)}</a>
    <p class="ctanote">${esc(c.ctaNote)}</p>
    <button type="button" class="link center" data-act="restart">${esc(c.restart)}</button>
  </section>`;
}

function outHref() {
  return cfg.demo ? `partner-demo.html?sid=${encodeURIComponent(sid)}` : `/go/out?sid=${encodeURIComponent(sid)}`;
}

function go(next: number) {
  step = next;
  render();
  window.scrollTo({ top: 0 });
  (app.querySelector("h1") as HTMLElement | null)?.focus({ preventScroll: true });
}

app.addEventListener("click", (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-g],[data-act]");
  if (!el) return;
  const act = el.dataset.act;
  if (act === "back") return go(Math.max(0, step - 1));
  if (act === "restart") { for (const k of Object.keys(a)) delete (a as Record<string, unknown>)[k]; resultSent = false; return go(0); }
  if (act === "out") {
    e.preventDefault();
    const eid = newEventId("OutboundClick", sid);
    pixelEvent("PartnerHandoff", eid);
    const href = cfg.demo ? outHref() : `${outHref()}&eid=${encodeURIComponent(eid)}`;
    if (cfg.demo) demoEvents.push({ at: Date.now(), body: { sid, name: "OutboundClick", eventId: eid, via: "/go/out" } }), window.dispatchEvent(new CustomEvent("demo-event"));
    // give the pixel a moment to send before the page unloads
    setTimeout(() => location.assign(href), window.fbq ? 250 : 0);
    return;
  }
  const g = el.dataset.g!, v = el.dataset.v!;
  firstTap();
  if (g === "amount") { a.amount = Number(v); return go(1); }
  if (g === "work") {
    if (a.work && isBusiness(a.work) !== isBusiness(v as Answers["work"])) delete a.incomeBand; // the band list changes
    a.work = v as Answers["work"]; return go(2);
  }
  if (g === "incomeBand") { a.incomeBand = Number(v); return go(3); }
  if (g === "track") a.track = v as Answers["track"];
  if (g === "emiBand") a.emiBand = Number(v);
  if (a.track !== undefined && a.emiBand !== undefined) return go(4);
  render();
  (app.querySelector(g === "track" ? ".q2" : ".q") as HTMLElement | null)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
});

$("#lang").addEventListener("click", () => {
  lang = lang === "hi" ? "en" : "hi";
  store.setLocal("pc_lang", lang);
  render();
});

function demoPanel() {
  const ribbon = $("#ribbon"), panel = $("#demo-panel");
  ribbon.hidden = false;
  ribbon.innerHTML = `Test build · demo mode: nothing is sent anywhere. <button type="button" id="show-events">Events (<span id="ev-n">0</span>)</button>`;
  const draw = () => {
    $("#ev-n").textContent = String(demoEvents.length);
    panel.innerHTML = `<div class="dp-head"><strong>Events this visit</strong><button type="button" id="dp-close">Close</button></div>
      <p class="dp-note">In production these go to our server; Meta receives only the event name.</p>
      <ol>${demoEvents.map((e) => `<li><code>${esc(e.body.name)}</code> ${e.body.answers ? `<span>${esc(JSON.stringify(e.body.answers))}</span>` : ""}</li>`).join("")}</ol>`;
  };
  window.addEventListener("demo-event", draw);
  ribbon.addEventListener("click", (e) => { if ((e.target as HTMLElement).closest("#show-events")) { panel.hidden = !panel.hidden; draw(); } });
  panel.addEventListener("click", (e) => { if ((e.target as HTMLElement).id === "dp-close") panel.hidden = true; });
  draw();
}

(async () => {
  cfg = await loadConfig();
  rules = cfg.rules;
  $("#brand").textContent = cfg.brand;
  if (cfg.pixelId && !cfg.demo) pixelInit(cfg.pixelId);
  if (cfg.demo) demoPanel();
  render();
  event("PageView", { utm: landing.utm, fbclid: landing.fbclid });
})();
