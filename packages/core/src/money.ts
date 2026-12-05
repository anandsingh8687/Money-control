// Money arithmetic used by the page, the API and the reports. One implementation, used everywhere.

/** Present value of 1 per month for n months at a monthly rate r (the loan an EMI of 1 can carry). */
export function pvFactor(monthlyRate: number, months: number): number {
  if (months <= 0) return 0;
  if (monthlyRate === 0) return months;
  return (1 - Math.pow(1 + monthlyRate, -months)) / monthlyRate;
}

/** The EMI for a loan of `principal` over n months at monthly rate r. */
export function emi(principal: number, monthlyRate: number, months: number): number {
  const f = pvFactor(monthlyRate, months);
  return f > 0 ? principal / f : 0;
}

/** Round down to a step (₹5,000 by default): an estimate never rounds up into a promise. */
export function floorTo(value: number, step = 5000): number {
  return Math.max(0, Math.floor(value / step) * step);
}

/** ₹1,23,456 in the Indian grouping. */
export function inr(value: number): string {
  const n = Math.round(value);
  const sign = n < 0 ? "-" : "";
  const s = String(Math.abs(n));
  const last = s.slice(-3);
  const rest = s.slice(0, -3);
  return `${sign}₹${rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," : ""}${last}`;
}

/** ₹1.5 lakh / ₹50,000: lakh above a lakh, rupees below. Truncated, never rounded up: ₹3,45,000 is "₹3.4 lakh". */
export function lakh(value: number): string {
  if (value >= 100000) {
    const l = Math.floor(value / 10000) / 10;
    const txt = Number.isInteger(l) ? String(l) : l.toFixed(1);
    return `₹${txt} lakh`;
  }
  return inr(value);
}
