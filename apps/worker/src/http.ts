// Response and request helpers. Nothing the Worker answers may be cached: every response is per click or
// per admin, so all of them carry no-store.

const NO_STORE = { "Cache-Control": "no-store" };

export const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...NO_STORE } });

export const fail = (status: number, error: string): Response => json({ error }, status);

export const csv = (text: string, filename: string): Response =>
  new Response(text, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${filename}"`, ...NO_STORE } });

/** A 302 whose Location may be relative: the Worker serves one origin and never needs to know its name. */
export const redirect = (location: string, headers: Record<string, string> = {}): Response =>
  new Response(null, { status: 302, headers: { Location: location, ...NO_STORE, ...headers } });

export function cookie(request: Request, name: string): string | undefined {
  for (const part of (request.headers.get("Cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return undefined;
}

// Match keys are capped so a hostile header cannot bloat a row.
export const clientIp = (request: Request) => request.headers.get("CF-Connecting-IP")?.slice(0, 64) || null;
export const userAgent = (request: Request) => request.headers.get("User-Agent")?.slice(0, 512) || null;

/** The body parsed as JSON, or undefined when it is over maxBytes or not JSON. */
export async function readJson(request: Request, maxBytes = Infinity): Promise<unknown> {
  if (Number(request.headers.get("Content-Length") ?? 0) > maxBytes) return undefined;
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > maxBytes) return undefined;
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return undefined;
  }
}

/** A page URL reduced to origin and path: Meta gets the page, never the sid or UTM fields in its query. */
export function pageUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  try {
    const u = new URL(raw);
    return /^https?:$/.test(u.protocol) ? `${u.origin}${u.pathname}`.slice(0, 300) : null;
  } catch {
    return null;
  }
}

export const isObject = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
