import { COPY, type Lang } from "@pc/core";
import { esc } from "./api";

/** The disclosure block every customer-facing page carries (AGENTS.md §3.5). */
export function footer(lang: Lang): string {
  const c = COPY[lang];
  return `<p class="disc">${esc(c.disclosure)}</p>
  <p class="disc">${esc(c.dataNote)}</p>
  <nav class="legal" aria-label="Legal"><a href="privacy.html">${esc(c.privacy)}</a><a href="terms.html">${esc(c.terms)}</a><a href="privacy.html#grievance">${esc(c.grievance)}</a></nav>`;
}
