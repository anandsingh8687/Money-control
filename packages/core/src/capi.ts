// Meta Conversions API payloads. Only events and a payout value ever leave us: never answers, income, credit
// track or tier. Match keys are the click cookie (fbc), the browser id (fbp), IP and user agent, and a hashed
// sub_id as external_id.

import { sha256Hex } from "./ids";

/** Our event names → what Meta receives. Standard names let Meta optimise for them directly. */
export const META_EVENT = {
  PageView: "PageView",
  BridgeStart: "BridgeStart", // custom
  Qualified: "Lead", // standard: a qualified check, the optimisation event until disbursals flow
  OutboundClick: "PartnerHandoff", // custom
  Disbursed: "Purchase", // standard: carries our payout as its value, for value optimisation
} as const;
export type OurEvent = keyof typeof META_EVENT;

export interface CapiEvent {
  event_name: string;
  event_time: number; // seconds
  event_id: string;
  action_source: "website";
  event_source_url?: string;
  user_data: { fbc?: string; fbp?: string; client_ip_address?: string; client_user_agent?: string; external_id?: string[] };
  custom_data?: { currency: "INR"; value: number };
}

export async function capiEvent(name: OurEvent, x: { subId: string; tsMs: number; eventId: string; url?: string; fbc?: string; fbp?: string; ip?: string; ua?: string; value?: number }): Promise<CapiEvent> {
  const user_data: CapiEvent["user_data"] = { external_id: [await sha256Hex(x.subId)] };
  if (x.fbc) user_data.fbc = x.fbc;
  if (x.fbp) user_data.fbp = x.fbp;
  if (x.ip) user_data.client_ip_address = x.ip;
  if (x.ua) user_data.client_user_agent = x.ua;
  const e: CapiEvent = { event_name: META_EVENT[name], event_time: Math.floor(x.tsMs / 1000), event_id: x.eventId, action_source: "website", user_data };
  if (x.url) e.event_source_url = x.url;
  if (name === "Disbursed" && typeof x.value === "number") e.custom_data = { currency: "INR", value: Math.round(x.value) };
  return e;
}

/** The HTTP request for a batch (Meta accepts up to 1,000 events per call). */
export function capiRequest(pixelId: string, token: string, events: CapiEvent[], o: { version?: string; testEventCode?: string } = {}) {
  const url = `https://graph.facebook.com/${o.version ?? "v21.0"}/${encodeURIComponent(pixelId)}/events?access_token=${encodeURIComponent(token)}`;
  const body: Record<string, unknown> = { data: events.slice(0, 1000) };
  if (o.testEventCode) body.test_event_code = o.testEventCode;
  return { url, body };
}

/** Events older than seven days are rejected by Meta; offline disbursals must be sent inside that window. */
export const CAPI_MAX_AGE_MS = 7 * 24 * 3600e3;
