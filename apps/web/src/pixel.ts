// The Meta pixel, loaded only when the server gives a pixel id. Automatic configuration is switched off
// BEFORE init: otherwise the pixel reads button labels on its own, and our buttons are income bands and
// credit history, which must never reach Meta (AGENTS.md §3.3).

type Fbq = ((...args: unknown[]) => void) & { callMethod?: (...a: unknown[]) => void; queue: unknown[]; loaded: boolean; version: string; push: unknown };
declare global { interface Window { fbq?: Fbq; _fbq?: Fbq } }

export function pixelInit(pixelId: string) {
  if (window.fbq) return;
  const f = function (...args: unknown[]) { f.callMethod ? f.callMethod(...args) : f.queue.push(args); } as Fbq;
  f.push = f; f.loaded = true; f.version = "2.0"; f.queue = [];
  window.fbq = f; window._fbq = f;
  const s = document.createElement("script");
  s.async = true; s.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.appendChild(s);
  f("set", "autoConfig", false, pixelId);
  f("init", pixelId);
}

/** Standard events (PageView, Lead) use "track"; ours (BridgeStart, PartnerHandoff) use "trackCustom". */
export function pixelEvent(name: string, eventID: string) {
  if (!window.fbq) return;
  const standard = name === "PageView" || name === "Lead";
  window.fbq(standard ? "track" : "trackCustom", name, {}, { eventID });
}
