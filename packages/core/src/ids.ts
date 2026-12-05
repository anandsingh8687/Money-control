// Click and event identifiers. A sub_id travels to the partner and comes back in their report; it carries no
// personal data, only randomness.

const ALPHABET = "0123456789abcdefghijkmnpqrstuvwxyz"; // no l, o: read aloud or typed, they are not confused

function randomBytes(n: number): Uint8Array {
  const b = new Uint8Array(n);
  globalThis.crypto.getRandomValues(b);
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
export const newEventId = (name: string, subId: string) => `${name}.${subId}.${randomId(6)}`;
export const isSubId = (s: unknown): boolean => typeof s === "string" && /^pc_[0-9a-z]{10}$/.test(s);

/** A stable 0..1 number for a sub_id, so the split assigns the same arm on every request. */
export function unitHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967296;
}

export async function sha256Hex(s: string): Promise<string> {
  const d = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
