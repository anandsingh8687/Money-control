// Privacy, terms and the partner stand-in share this: brand, company details and the test ribbon.
// Company details come from the build (VITE_*); until the owner sets them, the page says so plainly.

import "./base.css";
import "./check.css";
import { BRAND, esc } from "./api";
import { footer } from "./footer";

const env = import.meta.env;
const fields: Record<string, string | undefined> = {
  brand: BRAND,
  company: env.VITE_COMPANY_NAME,
  address: env.VITE_COMPANY_ADDRESS,
  grievanceName: env.VITE_GRIEVANCE_NAME,
  grievanceEmail: env.VITE_GRIEVANCE_EMAIL,
  updated: env.VITE_LEGAL_UPDATED || "6 December 2026",
};
let missing = 0;
document.querySelectorAll<HTMLElement>("[data-f]").forEach((el) => {
  const v = fields[el.dataset.f!];
  if (v) el.textContent = v;
  else { missing++; el.classList.add("todo"); el.textContent = `[${el.dataset.f} — set before launch]`; }
});
document.querySelectorAll<HTMLAnchorElement>("a[data-mail]").forEach((a) => { if (fields.grievanceEmail) a.href = `mailto:${fields.grievanceEmail}`; });
const foot = document.getElementById("foot");
if (foot) foot.innerHTML = footer(document.documentElement.lang.startsWith("en") ? "en" : "hi");
if (missing) {
  const r = document.getElementById("ribbon");
  if (r) { r.hidden = false; r.innerHTML = `Draft: ${missing} company detail${missing > 1 ? "s" : ""} not set yet, and a lawyer should review this page before launch.`; }
}
const sid = new URLSearchParams(location.search).get("sid");
const s = document.getElementById("sid");
if (s && sid) s.textContent = esc(sid);
