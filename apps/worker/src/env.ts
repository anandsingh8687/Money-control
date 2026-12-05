// The Worker's bindings and settings (docs/API.md, "Configuration").

export interface Env {
  DB: D1Database;
  ASSETS?: Fetcher;
  PARTNER_URL?: string;
  ADMIN_TOKEN?: string;
  META_PIXEL_ID?: string;
  META_CAPI_TOKEN?: string;
  META_TEST_EVENT_CODE?: string;
  META_API_VERSION?: string;
  AUTO_APPLY_WEIGHTS?: string;
  BRAND?: string;
}

/** What every route handler receives. `now` is read once, so one request has one time. */
export interface Call { request: Request; env: Env; ctx: ExecutionContext; now: number }

/** A blank [vars] entry in wrangler.toml counts as unset, the same as a missing one. */
export const setting = (v: string | undefined): string | undefined => v?.trim() || undefined;

/** Which secrets and ids are configured, for the dashboard; never their values. */
export const configured = (env: Env): Record<string, boolean> =>
  Object.fromEntries((["PARTNER_URL", "ADMIN_TOKEN", "META_PIXEL_ID", "META_CAPI_TOKEN"] as const).map((k) => [k, !!setting(env[k])]));
