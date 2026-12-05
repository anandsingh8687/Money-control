// The page's only link to the server. With no server (GitHub Pages, vite dev) it runs in demo mode: the same
// screens and the same events, kept in the browser and shown in the demo panel instead of being sent.

import { DEFAULT_RULES, type RuleSet } from "@pc/core";

export interface Config { brand: string; pixelId: string | null; demo: boolean; rules: RuleSet; rulesVersion: string }

export const BRAND: string = import.meta.env.VITE_BRAND || "Paisa Check";

export async function loadConfig(): Promise<Config> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 2500);
  try {
    const r = await fetch("/api/config", { headers: { accept: "application/json" }, signal: ctl.signal });
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("json")) throw new Error("no api");
    const j = (await r.json()) as Omit<Config, "demo">;
    return { ...j, brand: j.brand || BRAND, demo: false };
  } catch {
    return { brand: BRAND, pixelId: null, demo: true, rules: DEFAULT_RULES, rulesVersion: DEFAULT_RULES.version };
  } finally {
    clearTimeout(t);
  }
}

export interface DemoEvent { at: number; body: Record<string, unknown> }
export const demoEvents: DemoEvent[] = [];

export async function sendEvent(cfg: Config, body: Record<string, unknown>): Promise<{ tier?: string; qualified?: boolean } | null> {
  if (cfg.demo) {
    demoEvents.push({ at: Date.now(), body });
    console.info("[demo] event not sent:", body);
    window.dispatchEvent(new CustomEvent("demo-event"));
    return null;
  }
  try {
    const r = await fetch("/api/event", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive: true });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

export function cookie(name: string): string | undefined {
  const m = document.cookie.match(new RegExp(`(?:^|; )${name.replace(/[.$?*|{}()[\]\\/+^]/g, "\\$&")}=([^;]*)`));
  return m ? decodeURIComponent(m[1]) : undefined;
}

export const store = {
  get(k: string): string | null { try { return sessionStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { sessionStorage.setItem(k, v); } catch { /* private mode: fine */ } },
  getLocal(k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } },
  setLocal(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* fine */ } },
};

export const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
