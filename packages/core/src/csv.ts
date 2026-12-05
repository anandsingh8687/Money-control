// CSV in and out. The partner report and the Meta export arrive as CSV with headers that vary in case, spacing
// and wording; columns are found by candidate names, not by position.

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
      continue;
    }
    if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}

export const normHeader = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Rows as objects keyed by normalised header. */
export function records(text: string): Record<string, string>[] {
  const [head, ...body] = parseCsv(text);
  if (!head) return [];
  const keys = head.map(normHeader);
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
}

/** The first header among the candidates that exists, matched exactly then by containment. */
export function findColumn(headers: string[], candidates: string[]): string | undefined {
  const hs = headers.map(normHeader);
  for (const c of candidates) { const i = hs.indexOf(normHeader(c)); if (i >= 0) return hs[i]; }
  for (const c of candidates) { const n = normHeader(c); const i = hs.findIndex((h) => h.includes(n)); if (i >= 0) return hs[i]; }
  return undefined;
}

/** "₹1,23,456.00", "1.2 L", "(500)" → numbers; blanks → 0. */
export function num(v: string | undefined): number {
  if (!v) return 0;
  let s = v.trim().toLowerCase().replace(/₹|rs\.?|inr/g, "").replace(/,/g, "").trim();
  let mult = 1;
  if (/l(akh)?s?$/.test(s)) { mult = 100000; s = s.replace(/l(akh)?s?$/, "").trim(); }
  else if (/cr(ore)?s?$/.test(s)) { mult = 10000000; s = s.replace(/cr(ore)?s?$/, "").trim(); }
  const neg = /^\(.*\)$/.test(s);
  const n = parseFloat(s.replace(/[()]/g, ""));
  return Number.isFinite(n) ? (neg ? -n : n) * mult : 0;
}

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const esc = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(esc).join(",")).join("\n") + "\n";
}
