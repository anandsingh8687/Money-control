// Click and event identifiers. A sub_id travels to the partner and comes back in their report; it carries no
// personal data, only randomness.

const ALPHABET = "0123456789abcdefghijkmnpqrstuvwxyz"; // no l, o: read aloud or typed, they are not confused

function randomBytes(n: number): Uint8Array {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return b;
}

export function randomId(len = 10): string {
  const b = randomBytes(len);
  let s = "";
  for (let i = 0; i < len; i++) s += ALPHABET[b[i] % ALPHABET.length];
  return s;
}

/** pc_ + 10 characters: about 2^51 values, enough that two clicks never share one. */
export const newSubId = () => `pc_${randomId(10)}`;
/** An event id shared by the browser pixel and the server's CAPI call. It carries no sub_id: Meta never sees one. */
export const newEventId = (name: string) => `${name}.${randomId(14)}`;
export const isSubId = (s: unknown): boolean => typeof s === "string" && /^pc_[0-9a-z]{10}$/.test(s);

/** A stable 0..1 number for a sub_id, so the split assigns the same arm on every request. */
export function unitHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967296;
}

export async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** A disbursal's CAPI event id: the same for the same sub_id on every upload (so Meta de-duplicates a re-send),
 *  without carrying the sub_id itself. */
export async function disbursedEventId(subId: string): Promise<string> {
  return `Disbursed.${(await sha256Hex(`disbursed:${subId}`)).slice(0, 24)}`;
}
