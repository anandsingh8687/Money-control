// What the ad carries in (utm_* and fbclid) and what we hand on to the partner (utm_* and sub_id).

export const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;
export type Utm = Partial<Record<(typeof UTM_KEYS)[number], string>>;

const clean = (v: string | null | undefined, max = 120) => (v ?? "").replace(/[^\w\-.:{}]/g, "").slice(0, max);

/** The UTM fields and fbclid from a landing URL's query string, cleaned to safe characters. */
export function readLanding(search: string): { utm: Utm; fbclid?: string } {
  const q = new URLSearchParams(search);
  const utm: Utm = {};
  for (const k of UTM_KEYS) { const v = clean(q.get(k)); if (v) utm[k] = v; }
  const fbclid = clean(q.get("fbclid"), 500) || undefined;
  return { utm, fbclid };
}

/** Meta's click cookie format: fb.1.<creation ms>.<fbclid>. */
export const fbcFrom = (fbclid: string | undefined, ms: number) => (fbclid ? `fb.1.${ms}.${fbclid}` : undefined);

/** The parameter the partner echoes back in its report. If the partner uses another name, change it here (and add
 *  the name to the importer's candidates in imports.ts). */
export const SUBID_PARAM = "sub_id";

/** The partner link with our UTM fields and sub_id appended, keeping whatever the partner's link already has. */
export function partnerUrl(base: string, utm: Utm, subId: string, extra: Record<string, string> = {}): string {
  const u = new URL(base);
  for (const k of UTM_KEYS) if (utm[k] && !u.searchParams.has(k)) u.searchParams.set(k, utm[k]!);
  if (!u.searchParams.has("utm_source")) u.searchParams.set("utm_source", "meta");
  u.searchParams.set(SUBID_PARAM, subId);
  for (const [k, v] of Object.entries(extra)) u.searchParams.set(k, v);
  return u.toString();
}

/** The URL parameters to paste into every Meta ad, so each click carries its ad, ad set and campaign. */
export const META_URL_PARAMS =
  "utm_source=meta&utm_medium=paid_social&utm_campaign={{campaign.id}}&utm_term={{adset.id}}&utm_content={{ad.id}}";
