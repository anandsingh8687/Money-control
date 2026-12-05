// One chart form: a single-series bar chart over days, with a hover/tap tooltip. Single series, so no legend
// (the title names it); thin bars with a 2px gap, 4px rounded tops anchored square to the baseline; a recessive
// grid; text in text inks, never the series colour. The table view of the same numbers is the Report tab.

import { esc } from "./api";

export interface Bar { key: string; value: number; label: string }

const W = 640, H = 180, PAD_L = 44, PAD_B = 22, PAD_T = 10;

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

export function barChart(title: string, bars: Bar[], fmt: (v: number) => string): string {
  if (!bars.length) return `<figure class="chart"><figcaption>${esc(title)}</figcaption><p class="empty">No data yet.</p></figure>`;
  const max = niceMax(Math.max(...bars.map((b) => b.value)));
  const plotW = W - PAD_L, plotH = H - PAD_B - PAD_T;
  const step = plotW / bars.length;
  const bw = Math.max(2, step - 2);
  const y = (v: number) => PAD_T + plotH - (v / max) * plotH;
  const grid = [0, 0.5, 1].map((f) => {
    const gy = y(max * f);
    return `<line x1="${PAD_L}" x2="${W}" y1="${gy}" y2="${gy}" class="grid"/><text x="${PAD_L - 6}" y="${gy + 4}" class="tick" text-anchor="end">${esc(fmt(max * f))}</text>`;
  }).join("");
  const marks = bars.map((b, i) => {
    const x = PAD_L + i * step + 1, top = y(b.value), h = PAD_T + plotH - top;
    const r = Math.min(4, h, bw / 2);
    const d = h <= 0 ? "" : `M${x},${top + h}V${top + r}Q${x},${top} ${x + r},${top}H${x + bw - r}Q${x + bw},${top} ${x + bw},${top + r}V${top + h}Z`;
    return `<g class="bar" data-i="${i}"><rect class="hit" x="${PAD_L + i * step}" y="${PAD_T}" width="${step}" height="${plotH}"/>${d ? `<path d="${d}" class="mark"/>` : ""}</g>`;
  }).join("");
  const every = Math.ceil(bars.length / 6);
  const ticks = bars.map((b, i) => (i % every === 0 ? `<text x="${PAD_L + i * step + step / 2}" y="${H - 6}" class="tick" text-anchor="middle">${esc(b.key.slice(5))}</text>` : "")).join("");
  const data = esc(JSON.stringify(bars.map((b) => [b.key, b.label])));
  return `<figure class="chart" data-bars="${data}"><figcaption>${esc(title)}</figcaption>
    <div class="plot"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}, ${bars.length} days">${grid}${marks}${ticks}</svg><div class="tip" hidden></div></div></figure>`;
}

/** Wires hover and tap tooltips for every chart inside root. */
export function wireCharts(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>("figure.chart[data-bars]").forEach((fig) => {
    const bars = JSON.parse(fig.dataset.bars!) as [string, string][];
    const tip = fig.querySelector<HTMLElement>(".tip")!;
    const svg = fig.querySelector("svg")!;
    const show = (e: Event) => {
      const g = (e.target as Element).closest<SVGGElement>("g.bar");
      if (!g) return;
      const i = Number(g.dataset.i);
      fig.querySelectorAll("g.bar.on").forEach((x) => x.classList.remove("on"));
      g.classList.add("on");
      tip.hidden = false;
      tip.innerHTML = `<strong>${esc(bars[i][0])}</strong><br>${esc(bars[i][1])}`;
      const box = svg.getBoundingClientRect(), gb = g.getBoundingClientRect();
      const left = Math.min(Math.max(gb.left - box.left + gb.width / 2, 60), box.width - 60);
      tip.style.left = `${left}px`;
    };
    svg.addEventListener("pointermove", show);
    svg.addEventListener("click", show);
    svg.addEventListener("pointerleave", () => { tip.hidden = true; fig.querySelectorAll("g.bar.on").forEach((x) => x.classList.remove("on")); });
  });
}
