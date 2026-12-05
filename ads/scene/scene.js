// One scene for all ten ads. index.html?ad=a01 draws ad a01; window.render(t) sets every element for time t,
// so a frame depends on t alone and a render is the same every time. window.cues() gives the mixer the times
// of each voice line, the narrator and the taps.
//
// Inputs (served from ads/): ads.json, out/vo/<id>/lines.json (durations from voice.py) and
// out/shots/shots.json + PNGs (the real check page, from shots.ts). Every figure drawn comes from ads.json.

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const out3 = (p) => 1 - Math.pow(1 - p, 3);
const inout = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const back = (p) => { const c = 1.7; return p <= 0 ? 0 : 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); };
const lerp = (a, b, p) => a + (b - a) * p;
const inr = (n) => "₹" + Math.round(n).toLocaleString("en-IN");
const shake = (t, a, amp = 14) => { const p = seg(t, a, a + 0.45); return p > 0 && p < 1 ? Math.sin(p * Math.PI * 7) * amp * (1 - p) : 0; };

function el(parent, cls, html = "", css = {}) {
  const e = document.createElement("div");
  if (cls) e.className = cls;
  e.innerHTML = html;
  Object.assign(e.style, Object.fromEntries(Object.entries(css).map(([k, v]) => [k, typeof v === "number" ? v + "px" : v])));
  parent.appendChild(e);
  return e;
}
/** Opacity and a rise (or any extra transform) from one progress value. */
function show(e, p, { dy = 40, scale = null, x = 0, extra = "" } = {}) {
  e.style.opacity = String(clamp(p));
  const s = scale === null ? "" : ` scale(${scale})`;
  e.style.transform = `translate(${x}px, ${(1 - clamp(p)) * dy}px)${s} ${extra}`;
}

// ---------------------------------------------------------------------------------------------------------
// The modules: the story picture for the lines before the phone. Each gets its layer, the ad's visual
// parameters and the timeline, and returns an update(t). They draw between y 300 and 1000.

const M = {};

M.calendar = (root, v, T) => {
  const [l1, l2] = T.L;
  const card = el(root, "card", "", { left: 110, top: 300, width: 860, height: 680 });
  el(card, "label abs", "Is mahine", { left: 48, top: 44 });
  const bal = el(card, "mid abs", "", { right: 48, top: 30 });
  const cells = [];
  for (let d = 1; d <= 30; d++) {
    const i = d - 1, c = el(card, "abs", `<b>${d}</b>`, {
      left: 48 + (i % 7) * 112, top: 140 + Math.floor(i / 7) * 100, width: 98, height: 86, borderRadius: 18,
      background: "var(--sunk)", fontSize: 30, fontWeight: 650, color: "var(--ink-2)", display: "grid", placeItems: "center",
    });
    cells.push(c);
  }
  const sal = el(root, "chip good", `+${inr(v.from)} salary`, { left: 300, top: 326 });
  const circle = el(card, "abs", "", { width: 116, height: 104, borderRadius: 30, border: "7px solid var(--block)" });
  const day20 = 19; circle.style.left = 48 + (day20 % 7) * 112 - 9 + "px"; circle.style.top = 140 + Math.floor(day20 / 7) * 100 - 9 + "px";
  const tag = el(root, "tag", "Udaharan", { left: 110, top: 1000 });
  return (t) => {
    show(card, out3(seg(t, 0, 0.35)), { dy: 60 });
    const drop = back(seg(t, l1.a + 0.25, l1.a + 0.75));
    show(sal, drop, { dy: -120 });
    const run = inout(seg(t, l2.a - 0.3, l2.a + 1.3));
    const balance = t < l1.a + 0.6 ? 0 : lerp(v.from, v.to, run);
    bal.textContent = inr(balance);
    bal.style.color = balance && balance < 5000 ? "var(--block)" : "var(--ink)";
    const upto = 1 + Math.floor(run * 19);
    cells.forEach((c, i) => {
      const on = i === 0 ? t >= l1.a + 0.6 : run > 0 && i < upto;
      c.style.background = i === 0 && on ? "var(--accent-soft)" : on ? "var(--watch-soft)" : "var(--sunk)";
      c.style.color = on ? (i === 0 ? "var(--accent)" : "var(--watch)") : "var(--ink-2)";
    });
    show(circle, back(seg(t, l2.a + 1.3, l2.a + 1.7)), { dy: 0, scale: lerp(1.5, 1, out3(seg(t, l2.a + 1.3, l2.a + 1.7))) });
    show(tag, seg(t, 0.4, 0.8), { dy: 10 });
  };
};

M.spiral = (root, v, T) => {
  const [l1, l2] = T.L;
  const cc = el(root, "abs", `<div style="position:absolute;left:56px;top:70px;width:96px;height:72px;border-radius:14px;background:linear-gradient(135deg,#e9d38c,#b99a46)"></div>
    <div style="position:absolute;left:56px;bottom:56px;font-size:40px;letter-spacing:6px;color:#e8eef2;font-weight:600">•••• •••• ••••</div>`,
    { left: 230, top: 290, width: 620, height: 370, borderRadius: 40, background: "linear-gradient(135deg,#1f3442,#14212b)", boxShadow: "0 30px 70px rgba(20,33,43,.3)" });
  const st = el(root, "card", "", { left: 120, top: 560, width: 840, height: 440 });
  el(st, "label abs", "Card statement", { left: 46, top: 34 });
  const months = ["Sitambar", "Aktubar", "Navambar"];
  const rows = months.map((m, i) => el(st, "abs", `<span style="color:var(--ink-2)">${m}</span> · Minimum due <b>${inr(v.bill * 0.05)}</b> <span style="color:var(--accent)">✓</span>`,
    { left: 46, top: 100 + i * 74, fontSize: 36, fontWeight: 500 }));
  const owe = el(st, "abs", `Baaki bill <b class="n">${inr(v.bill)}</b>`, { left: 46, top: 336, fontSize: 46, fontWeight: 600 });
  const n = owe.querySelector(".n");
  const tag = el(root, "tag", "Udaharan", { right: 120, top: 1018 });
  return (t) => {
    show(cc, out3(seg(t, 0, 0.4)), { dy: -40, extra: `rotate(${lerp(-8, -3, out3(seg(t, 0, 0.6)))}deg)` });
    show(st, out3(seg(t, 0.25, 0.65)), { dy: 80 });
    rows.forEach((r, i) => show(r, out3(seg(t, l1.a + 0.3 + i * 0.55, l1.a + 0.6 + i * 0.55)), { dy: 20 }));
    const hit = seg(t, l2.a, l2.a + 0.3);
    n.style.color = hit > 0 ? "var(--block)" : "var(--ink)";
    owe.style.transform = `translateX(${shake(t, l2.a + 0.05, 12)}px)`;
    show(tag, seg(t, 0.5, 0.9), { dy: 10 });
  };
};

M.notice = (root, v, T) => {
  const [l1, l2] = T.L;
  const paper = el(root, "abs", `<div style="position:absolute;left:50%;top:-22px;width:44px;height:44px;margin-left:-22px;border-radius:50%;background:var(--block);box-shadow:0 6px 12px rgba(0,0,0,.25)"></div>
    <div style="font-size:64px;font-weight:900;letter-spacing:10px;text-align:center;margin-top:46px">NOTICE</div>
    <div style="height:4px;background:#e2d6b0;margin:22px 60px 30px"></div>
    <div style="font-size:42px;line-height:1.35;text-align:center;padding:0 56px;font-weight:550">School fees jama karne ki<br><b>last date: agle hafte</b></div>`,
    { left: 150, top: 300, width: 780, height: 430, background: "#fffaf0", borderRadius: 18, boxShadow: "0 26px 60px rgba(20,33,43,.16)", border: "2px solid #eadfc3" });
  const due = el(root, "chip watch", `${v.days} din baaki`, { left: 640, top: 270 });
  const loan = el(root, "card", `<div class="label" style="position:absolute;left:44px;top:34px">Jaldi mein bada loan</div>
    <div class="mid" style="position:absolute;left:44px;top:86px">${inr(300000)}</div>`, { left: 150, top: 770, width: 560, height: 190 });
  const emi = el(root, "chip block", "EMI chubhti", { left: 640, top: 830 });
  return (t) => {
    show(paper, back(seg(t, 0, 0.5)), { dy: -80, extra: "rotate(-2deg)" });
    show(due, back(seg(t, l1.a + 0.9, l1.a + 1.3)), { dy: 0, scale: lerp(0.6, 1, back(seg(t, l1.a + 0.9, l1.a + 1.3))), extra: `translateX(${shake(t, l1.a + 2.2, 8)}px)` });
    show(loan, out3(seg(t, l2.a - 0.1, l2.a + 0.3)), { x: lerp(300, 0, out3(seg(t, l2.a - 0.1, l2.a + 0.4))), dy: 0 });
    show(emi, back(seg(t, l2.a + 1.0, l2.a + 1.4)), { dy: 0, extra: `translateX(${shake(t, l2.a + 1.4, 12)}px)` });
  };
};

M.wedding = (root, v, T) => {
  const [l1, l2] = T.L;
  const flowers = Array.from({ length: 13 }, (_, i) => el(root, "abs", "", {
    left: 60 + i * 76, top: 250 + Math.sin((i / 12) * Math.PI) * 60, width: 58, height: 58, borderRadius: "50%",
    background: i % 2 ? "#f2a516" : "#e8641b", boxShadow: "inset 0 -6px 0 rgba(0,0,0,.12)" }));
  const card = el(root, "card", "", { left: 140, top: 380, width: 800, height: 620 });
  el(card, "abs", `<span class="label">Shaadi · mera hissa</span>`, { left: 48, top: 40 });
  const rows = v.items.map(([name, amt], i) => el(card, "abs", `<span>${name}</span><b style="position:absolute;right:0">${inr(amt)}</b>`,
    { left: 48, right: 48, top: 112 + i * 84, fontSize: 44, fontWeight: 550 }));
  el(card, "abs", "", { left: 48, right: 48, top: 466, height: 3, background: "var(--line)" });
  const total = el(card, "abs", `<span>Kul</span><b style="position:absolute;right:0" class="n"></b>`, { left: 48, right: 48, top: 492, fontSize: 56, fontWeight: 800 });
  const tn = total.querySelector(".n");
  const tag = el(root, "tag", "Udaharan", { left: 140, top: 1018 });
  const sum = v.items.reduce((s, x) => s + x[1], 0);
  return (t) => {
    flowers.forEach((f, i) => show(f, back(seg(t, i * 0.04, 0.35 + i * 0.04)), { dy: -60 }));
    show(card, out3(seg(t, 0.2, 0.6)), { dy: 70 });
    const step = (l2.b - l2.a) / (rows.length + 0.6);
    let shown = 0;
    rows.forEach((r, i) => { const p = out3(seg(t, l2.a + i * step - 0.1, l2.a + i * step + 0.2)); if (p > 0.5) shown += v.items[i][1]; show(r, p, { dy: 24 }); });
    tn.textContent = inr(shown);
    tn.style.color = shown >= sum ? "var(--watch)" : "var(--ink)";
    show(total, seg(t, l2.a, l2.a + 0.2), { dy: 0 });
    show(tag, seg(t, 0.5, 0.9), { dy: 10 });
  };
};

M.hospital = (root, v, T) => {
  const [l1, l2] = T.L;
  const desk = el(root, "card", `<div style="position:absolute;left:44px;top:40px;width:110px;height:110px;border-radius:28px;background:var(--accent-soft);display:grid;place-items:center">
      <div style="position:relative;width:56px;height:56px"><div style="position:absolute;left:19px;top:0;width:18px;height:56px;background:var(--accent);border-radius:4px"></div><div style="position:absolute;top:19px;left:0;height:18px;width:56px;background:var(--accent);border-radius:4px"></div></div></div>
    <div class="label" style="position:absolute;left:184px;top:48px">Reception</div>
    <div class="mid" style="position:absolute;left:184px;top:86px">Token ${v.token}</div>`, { left: 140, top: 300, width: 800, height: 200 });
  const slip = el(root, "card", `<div class="label" style="position:absolute;left:44px;top:36px">Deposit</div>
    <div style="position:absolute;left:44px;top:84px;font-size:52px;font-weight:800">Abhi jama kijiye</div>`, { left: 200, top: 540, width: 680, height: 190, background: "var(--watch-soft)", borderColor: "#efd9a6" });
  const amts = [[100000, 150, 790], [300000, 600, 770], [500000, 380, 880]].map(([a, x, y]) => el(root, "chip ink", inr(a), { left: x, top: y }));
  const pause = el(root, "abs", `<div style="position:absolute;left:58px;top:46px;width:26px;height:88px;border-radius:8px;background:var(--accent)"></div><div style="position:absolute;right:58px;top:46px;width:26px;height:88px;border-radius:8px;background:var(--accent)"></div>`,
    { left: 450, top: 770, width: 180, height: 180, borderRadius: "50%", background: "var(--accent-soft)", border: "6px solid var(--accent)" });
  return (t) => {
    show(desk, out3(seg(t, 0, 0.4)), { dy: -60 });
    show(slip, back(seg(t, l1.a + 0.4, l1.a + 0.9)), { dy: 60 });
    const calm = seg(t, l2.b - 0.9, l2.b - 0.4);
    amts.forEach((c, i) => {
      const p = back(seg(t, l2.a + 0.1 + i * 0.35, l2.a + 0.45 + i * 0.35));
      show(c, p * (1 - calm), { dy: 0, scale: lerp(0.5, 1, p), extra: `rotate(${Math.sin(t * 9 + i * 2) * 5 * (1 - calm)}deg)` });
    });
    show(pause, back(seg(t, l2.b - 0.6, l2.b - 0.2)), { dy: 0, scale: lerp(0.5, 1, back(seg(t, l2.b - 0.6, l2.b - 0.2))) });
  };
};

M.shelves = (root, v, T) => {
  const [l1, l2] = T.L;
  const rack = el(root, "card", "", { left: 110, top: 300, width: 860, height: 700 });
  el(rack, "label abs", "Godown", { left: 46, top: 36 });
  const filled = [1, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 0];
  const boxes = [], holes = [];
  for (let r = 0; r < 3; r++) {
    el(rack, "abs", "", { left: 36, right: 36, top: 290 + r * 190, height: 10, borderRadius: 5, background: "#c9b89a" });
    for (let c = 0; c < 5; c++) {
      const i = r * 5 + c, x = 56 + c * 154, y = 150 + r * 190;
      if (filled[i]) boxes.push(el(rack, "abs", "", { left: x, top: y, width: 130, height: 130, borderRadius: 14, background: "linear-gradient(#d9a35f,#c0843f)", boxShadow: "inset 0 -10px 0 rgba(0,0,0,.08)" }));
      else holes.push(el(rack, "abs", "?", { left: x, top: y, width: 130, height: 130, borderRadius: 14, border: "5px dashed #c9b89a", display: "grid", placeItems: "center", fontSize: 64, fontWeight: 800, color: "transparent" }));
    }
  }
  const half = el(root, "chip watch", "Aadha khaali", { left: 640, top: 330 });
  return (t) => {
    show(rack, out3(seg(t, 0, 0.4)), { dy: 60 });
    boxes.forEach((b, i) => show(b, back(seg(t, 0.3 + i * 0.07, 0.6 + i * 0.07)), { dy: -50 }));
    holes.forEach((h, i) => { show(h, seg(t, l1.a + 1.2, l1.a + 1.5), { dy: 0 }); const q = seg(t, l2.a + 0.8 + i * 0.08, l2.a + 1.1 + i * 0.08); h.style.color = q > 0 ? "var(--watch)" : "transparent"; h.style.borderColor = q > 0 ? "var(--watch)" : "#c9b89a"; });
    show(half, back(seg(t, l1.a + 1.3, l1.a + 1.7)), { dy: 0, scale: lerp(0.6, 1, back(seg(t, l1.a + 1.3, l1.a + 1.7))) });
  };
};

M.calculator = (root, v, T) => {
  const [l1, l2] = T.L;
  const calc = el(root, "card", "", { left: 160, top: 290, width: 760, height: 330, background: "#14212b", borderColor: "#14212b" });
  el(calc, "abs", "Loan", { left: 48, top: 40, fontSize: 32, color: "#9fb0bd", fontWeight: 600 });
  const disp = el(calc, "abs", "", { right: 48, top: 110, fontSize: 120, fontWeight: 800, color: "#fff", letterSpacing: -3 });
  const res = el(root, "card", "", { left: 110, top: 650, width: 860, height: 370 });
  el(res, "label abs", "EMI har mahine", { left: 46, top: 36 });
  const rows = v.rows.map(([n, emi], i) => el(res, "abs", `<span>${n} mahine</span><b style="position:absolute;right:0">~${inr(emi)}</b>`,
    { left: 46, right: 46, top: 100 + i * 96, fontSize: 56, fontWeight: 600 }));
  const note = el(res, "abs", `${Math.round(v.rate * 100)}% saalana maan ke · udaharan`, { left: 46, top: 300, fontSize: 30, color: "var(--watch)", fontWeight: 700 });
  return (t) => {
    show(calc, out3(seg(t, 0, 0.4)), { dy: -60 });
    disp.textContent = inr(v.principal * out3(seg(t, l1.a + 0.2, l1.a + 1.3)));
    show(res, out3(seg(t, l2.a - 0.2, l2.a + 0.2)), { dy: 60 });
    const d = l2.b - l2.a;
    rows.forEach((r, i) => show(r, back(seg(t, l2.a + 0.2 + i * d * 0.5, l2.a + 0.5 + i * d * 0.5)), { dy: 24 }));
    show(note, seg(t, l2.a + 0.4, l2.a + 0.8), { dy: 0 });
  };
};

M.doorway = (root, v, T) => {
  const [l1, l2] = T.L;
  const app = el(root, "card", `<div class="label" style="position:absolute;left:46px;top:40px">Loan application</div>
    <div class="big" style="position:absolute;left:46px;top:90px">${inr(500000)}</div>`, { left: 150, top: 360, width: 780, height: 300 });
  const stamp = el(root, "stamp", "Mana", { left: 560, top: 560 });
  const door = el(root, "abs", `<div style="position:absolute;left:0;top:0;width:30px;height:520px;background:var(--ink);border-radius:8px"></div>
    <div style="position:absolute;right:0;top:0;width:30px;height:520px;background:var(--ink);border-radius:8px"></div>
    <div style="position:absolute;left:-30px;right:-30px;top:-34px;height:34px;background:var(--ink);border-radius:8px"></div>
    <div class="label" style="position:absolute;left:-60px;right:-60px;top:-90px;text-align:center">Income ke hisaab se</div>`, { left: 640, top: 440, width: 300, height: 520 });
  const big = el(root, "abs", `<div style="font-size:54px;font-weight:800">Maanga</div>`, { left: 80, top: 440, width: 420, height: 420, borderRadius: 28, background: "var(--block-soft)", border: "6px solid var(--block)", color: "var(--block)", display: "grid", placeItems: "center" });
  const fit = el(root, "abs", `<div style="font-size:40px;font-weight:800;text-align:center">Sahi<br>amount</div>`, { left: 80, top: 660, width: 220, height: 220, borderRadius: 24, background: "var(--accent-soft)", border: "6px solid var(--accent)", color: "var(--accent)", display: "grid", placeItems: "center" });
  return (t) => {
    const leave = seg(t, l2.a - 0.3, l2.a);
    show(app, out3(seg(t, 0, 0.4)) * (1 - leave), { dy: 60 });
    show(stamp, back(seg(t, l1.a + 0.5, l1.a + 0.75)) * (1 - leave), { dy: 0, scale: lerp(2.2, 1, out3(seg(t, l1.a + 0.5, l1.a + 0.75))), extra: "rotate(-10deg)" });
    show(door, out3(seg(t, l2.a, l2.a + 0.35)), { dy: 40 });
    const d = l2.b - l2.a;
    const slide = out3(seg(t, l2.a + 0.3, l2.a + 0.3 + d * 0.35));
    show(big, seg(t, l2.a + 0.2, l2.a + 0.4) * (1 - seg(t, l2.a + d * 0.75, l2.a + d * 0.9)), { dy: 0, x: lerp(-200, 140, slide) + shake(t, l2.a + 0.3 + d * 0.35, 16) });
    const go = inout(seg(t, l2.a + d * 0.8, l2.b + 0.2));
    show(fit, seg(t, l2.a + d * 0.75, l2.a + d * 0.85), { dy: 0, x: lerp(-60, 680, go) });
  };
};

M.slip = (root, v, T) => {
  const [l1] = T.L;
  const who = el(root, "abs", "A", { left: 120, top: 380, width: 110, height: 110, borderRadius: "50%", background: "#c9b89a", color: "#fff", fontSize: 54, fontWeight: 800, display: "grid", placeItems: "center" });
  el(root, "label abs", "Agent", { left: 250, top: 330 });
  const bubble = el(root, "card", "", { left: 250, top: 380, width: 720, height: 300, borderRadius: "10px 44px 44px 44px" });
  const txt = el(bubble, "abs", "", { left: 48, top: 44, right: 48, fontSize: 54, fontWeight: 650, lineHeight: 1.3 });
  const full = "Loan karwa dunga… bas thoda commission.";
  const chip = el(root, "chip watch", "Commission?", { left: 560, top: 730 });
  return (t) => {
    show(who, back(seg(t, 0, 0.35)), { dy: 0, scale: lerp(0.5, 1, back(seg(t, 0, 0.35))) });
    show(bubble, out3(seg(t, 0.15, 0.5)), { dy: 40 });
    txt.textContent = full.slice(0, Math.round(full.length * seg(t, l1.a + 0.1, l1.b - 0.6)));
    show(chip, back(seg(t, l1.b - 0.5, l1.b - 0.1)), { dy: 0, scale: lerp(0.6, 1, back(seg(t, l1.b - 0.5, l1.b - 0.1))), extra: `translateX(${shake(t, l1.b, 8)}px)` });
  };
};

M.shrink = (root, v, T) => {
  const [l1, l2] = T.L;
  const ask = el(root, "card", `<div class="label" style="position:absolute;left:46px;top:38px">Maanga</div><div class="big" style="position:absolute;left:46px;top:84px">${inr(v.ask)}</div>`,
    { left: 140, top: 300, width: 800, height: 260, transformOrigin: "0 0" });
  const got = el(root, "card", `<div class="label" style="position:absolute;left:46px;top:38px">Offer</div><div class="big" style="position:absolute;left:46px;top:84px;color:var(--watch)">${inr(v.got)}</div>`,
    { left: 140, top: 600, width: 800, height: 260, background: "var(--watch-soft)", borderColor: "#efd9a6" });
  const inc = el(root, "chip good", "Income", { left: 170, top: 900 });
  const emi = el(root, "chip watch", "Chal rahi EMI", { left: 500, top: 900 });
  const lens = el(root, "abs", "", { width: 370, height: 132, borderRadius: 66, border: "9px solid var(--ink)", top: 876 });
  el(lens, "abs", "", { width: 70, height: 16, background: "var(--ink)", borderRadius: 8, left: 318, top: 104, transform: "rotate(40deg)", transformOrigin: "0 50%" });
  return (t) => {
    const d = l1.b - l1.a, drop = l1.a + d * 0.55;
    const sh = out3(seg(t, drop, drop + 0.5));
    show(ask, out3(seg(t, 0, 0.4)), { dy: -60, scale: lerp(1, 0.82, sh) });
    ask.style.filter = `grayscale(${sh})`; ask.style.opacity = String(clamp(out3(seg(t, 0, 0.4))) * lerp(1, 0.6, sh));
    show(got, back(seg(t, drop, drop + 0.5)), { dy: 120 });
    const d2 = l2.b - l2.a;
    show(inc, back(seg(t, l2.a + 0.1, l2.a + 0.45)), { dy: 30 });
    show(emi, back(seg(t, l2.a + d2 * 0.5, l2.a + d2 * 0.5 + 0.35)), { dy: 30 });
    const mv = inout(seg(t, l2.a + d2 * 0.45, l2.a + d2 * 0.65));
    show(lens, seg(t, l2.a + 0.2, l2.a + 0.5), { dy: 0, x: lerp(80, 470, mv) });
  };
};

// ---------------------------------------------------------------------------------------------------------

function timeline(ad, d) {
  const gap = 0.3, L = [];
  let t = 0.35;
  ad.lines.forEach((_, k) => { L.push({ a: t, b: t + d.lines[k] }); t += d.lines[k] + gap; });
  const phoneA = L[ad.phoneFrom ?? 2].a - 0.25;
  let narA = L[L.length - 1].b + 0.55;
  if (narA - phoneA < 4.2) narA = phoneA + 4.2; // the phone needs about four seconds to read
  const endA = narA - 0.3, narB = narA + d.narrator;
  const D = endA - phoneA;
  const taps = [phoneA + 0.2 * D, phoneA + 0.5 * D];
  const slides = [phoneA + 0.29 * D, phoneA + 0.59 * D];
  return { L, phoneA, endA, narA, narB, taps, slides, dur: +(narB + 1.4).toFixed(2) };
}

async function boot() {
  const q = new URLSearchParams(location.search);
  const id = q.get("ad") || "a01";
  const spec = await (await fetch("../ads.json")).json();
  const ad = spec.ads.find((a) => a.id === id);
  const d = await (await fetch(`../out/vo/${id}/lines.json`)).json();
  const shots = await (await fetch("../out/shots/shots.json")).json();
  const T = timeline(ad, d);
  const stage = document.getElementById("stage");
  const fitStage = () => { const s = Math.min(innerWidth / 1080, innerHeight / 1920); stage.style.transform = `scale(${s})`; };
  fitStage(); addEventListener("resize", fitStage);

  el(stage, "wash");
  const story = el(stage, "layer");
  const update = M[ad.visual.module](story, ad.visual, T);

  // the phone, with the three real screens
  const flow = ad.visual.flow, meta = shots[flow];
  const phone = el(stage, "phone");
  const screen = el(phone, "screen");
  el(screen, "notch");
  const imgs = [0, 1, 2].map((i) => { const im = document.createElement("img"); im.src = `../out/shots/${flow}-${i}.png`; screen.appendChild(im); return im; });
  const W = 656, H = 1420; // the phone's screen, the 390 x 844 page scaled
  const picks = meta.taps.slice(0, 2).map((b) => el(screen, "pick", "", { left: b.x * W - 6, top: b.y * H - 6, width: b.w * W + 12, height: b.h * H + 12 }));
  const tapsEl = meta.taps.slice(0, 2).map((b) => el(screen, "tap", "", { left: (b.x + b.w * 0.62) * W, top: (b.y + b.h * 0.55) * H }));
  const rb = meta.range;
  const ring = rb ? el(screen, "ring", "", { left: rb.x * W - 16, top: rb.y * H - 14, width: rb.w * W + 32, height: rb.h * H + 28 }) : null;

  // captions
  const caps = ad.lines.map((l) => { const c = el(stage, "cap", ""); const s = document.createElement("span"); s.textContent = l.show; c.appendChild(s); return c; });

  // end card
  const ec = spec.endCard;
  const end = el(stage, "end", `
    <div class="brand"><div class="mark"><svg width="46" height="46" viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="#0b6e4f" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg></div><span></span></div>
    <div class="promise"></div><div class="sub"></div><div class="btn"></div><div class="disc"></div>`);
  end.querySelector(".brand span").textContent = ec.brand;
  end.querySelector(".promise").textContent = ec.promise;
  end.querySelector(".sub").textContent = ec.sub;
  end.querySelector(".btn").textContent = ec.button;
  end.querySelector(".disc").textContent = ec.disclosure;
  const parts = ["brand", "promise", "sub", "btn", "disc"].map((c) => end.querySelector("." + c));

  await Promise.all(imgs.map((im) => (im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; }))));
  await document.fonts.ready;

  window.render = (t) => {
    // story, then the phone takes over
    const away = inout(seg(t, T.phoneA - 0.05, T.phoneA + 0.4));
    story.style.opacity = String(1 - away);
    story.style.transform = `scale(${lerp(1, 0.92, away)})`;
    update(t);
    const up = out3(seg(t, T.phoneA, T.phoneA + 0.5));
    phone.style.opacity = up > 0 ? "1" : "0";
    phone.style.transform = `translateY(${lerp(1500, 0, up)}px) scale(${lerp(1, 1.12, inout(seg(t, T.slides[1] + 0.3, T.slides[1] + 1.0)))})`;
    // screens slide left at each tap
    const s1 = inout(seg(t, T.slides[0], T.slides[0] + 0.35)), s2 = inout(seg(t, T.slides[1], T.slides[1] + 0.35));
    const pos = [-s1 * 100, (1 - s1) * 100 - s2 * 100, (1 - s2) * 100];
    imgs.forEach((im, i) => { im.style.transform = `translateX(${pos[i]}%)`; });
    picks.forEach((p, i) => { const on = seg(t, T.taps[i], T.taps[i] + 0.08); p.style.opacity = String(on); p.style.transform = `translateX(${(pos[i] * W) / 100}px)`; });
    tapsEl.forEach((e, i) => { const p = seg(t, T.taps[i] - 0.12, T.taps[i] + 0.4); e.style.opacity = String(p > 0 && p < 1 ? (p < 0.25 ? p * 4 : (1 - p) / 0.75) : 0); e.style.transform = `scale(${lerp(0.4, 1.15, out3(p))})`; });
    if (ring) { const p = back(seg(t, T.slides[1] + 0.55, T.slides[1] + 0.95)); ring.style.opacity = String(clamp(p)); ring.style.transform = `scale(${lerp(1.15, 1, clamp(p))})`; }
    // captions: each line while it is spoken
    caps.forEach((c, k) => {
      const { a, b } = T.L[k];
      const next = T.L[k + 1] ? T.L[k + 1].a - 0.12 : T.endA;
      const p = seg(t, a - 0.12, a + 0.08) * (1 - seg(t, Math.min(b + 0.25, next), Math.min(b + 0.25, next) + 0.1));
      show(c, out3(p), { dy: 18 });
    });
    // end card wipes up as the narrator starts
    const w = inout(seg(t, T.endA, T.endA + 0.45));
    end.style.clipPath = `inset(${(1 - w) * 100}% 0 0 0)`;
    end.style.visibility = w > 0 ? "visible" : "hidden";
    parts.forEach((p, i) => show(p, out3(seg(t, T.endA + 0.2 + i * 0.14, T.endA + 0.55 + i * 0.14)), { dy: 30, extra: i === 3 ? "translateX(-50%)" : "" }));
  };
  window.cues = () => ({ id, dur: T.dur, lines: T.L.map((l) => l.a), narrator: T.narA, taps: T.taps, slides: T.slides, phone: T.phoneA, end: T.endA, bed: ad.bed });
  window.render(Number(q.get("t") || 0));
}

window.ready = boot();
