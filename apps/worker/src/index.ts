// One Worker serves the check page's static files and its API on one origin (docs/API.md). The routes below
// are the contract; every other path is a static asset.

import { admin } from "./admin";
import { weekly } from "./cron";
import type { Call, Env } from "./env";
import { fail } from "./http";
import { config, event, go, goOut } from "./routes";

const PUBLIC: Record<string, (call: Call) => Promise<Response>> = {
  "GET /go": go,
  "GET /go/out": goOut,
  "GET /api/config": config,
  "POST /api/event": event,
};

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { pathname } = new URL(request.url);
    const route = pathname.startsWith("/api/admin/") ? admin : PUBLIC[`${request.method} ${pathname}`];
    if (!route) return env.ASSETS ? env.ASSETS.fetch(request) : new Response("Not found", { status: 404 });
    try {
      return await route({ request, env, ctx, now: Date.now() });
    } catch (e) {
      console.error("request failed", request.method, pathname, e instanceof Error ? e.message : String(e));
      return fail(500, "internal error");
    }
  },

  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    await weekly(env, controller.scheduledTime);
  },
} satisfies ExportedHandler<Env>;
