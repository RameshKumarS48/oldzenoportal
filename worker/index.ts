/**
 * The live Portal is static files (Next `output: "export"` in out/), served by
 * Cloudflare static assets for free and without request limits. This Worker
 * only runs when no file matches the request, and does two small things:
 *
 * 1. /api/sheets — the weekly bikes-sold actuals from the sales Google Sheet.
 *    Cached for 5 minutes, so the sheet is fetched and parsed rarely.
 * 2. Record pages — /vehicle-tracking/<vin>, /dashboards/<id> and the like are
 *    built once, for the id "_". Any real id gets that page; the page reads the
 *    id from the address bar (src/lib/static-route.ts).
 */
import { buildSheetActuals } from "../src/lib/sheets-actuals";

interface Env {
  ASSETS: { fetch: (req: Request | URL | string) => Promise<Response> };
}
// Just the bits of the Workers runtime used here, so no extra type packages.
interface Ctx { waitUntil(p: Promise<unknown>): void }
const edgeCache = () => (caches as unknown as { default: Cache }).default;

// Record routes. ":" is a record id (built as "_"), "*" any segment kept as is.
// More specific first. Keep in step with the [param] folders under src/app.
const RECORD_ROUTES = [
  "battery-tracking/:",
  "dashboard/:/edit",
  "dashboard/:",
  "dashboards/:",
  "forms/:",
  "network-pricing/*/:",
  "partners/:",
  "vehicle-tracking/:",
  "zeno-charging/:/edit",
  "zeno-charging/:",
  "invite/:",
  "verify-email/:",
].map((r) => r.split("/"));

/** The built path to serve for a record URL, or null. Keeps anything after
 *  the route (Next's data files) and a file extension on the id ("abc.txt"). */
function placeholderPath(pathname: string): string | null {
  const segs = pathname.split("/").filter(Boolean);
  for (const route of RECORD_ROUTES) {
    if (segs.length < route.length) continue;
    const last = route.length - 1;
    const out = [...segs];
    let ok = true;
    for (let i = 0; i < route.length && ok; i++) {
      const want = route[i];
      const seg = segs[i];
      if (want === ":") {
        // Only the final route segment may carry Next's ".txt" data suffix.
        const dot = i === last && segs.length === route.length ? seg.indexOf(".") : -1;
        out[i] = dot > 0 ? "_" + seg.slice(dot) : "_";
      } else if (want !== "*" && want !== seg && !(i === last && seg.startsWith(want + "."))) {
        ok = false;
      }
    }
    if (ok) return "/" + out.join("/");
  }
  return null;
}

async function sheets(ctx: Ctx, req: Request): Promise<Response> {
  const cache = edgeCache();
  const key = new Request(new URL("/api/sheets", req.url).toString());
  const hit = await cache.match(key);
  if (hit) return hit;
  const { status, body } = await buildSheetActuals();
  const res = new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": status === 200 ? "public, max-age=300" : "no-store" },
  });
  if (status === 200) ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}

const worker = {
  async fetch(req: Request, env: Env, ctx: Ctx): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/api/sheets") return sheets(ctx, req);

    const built = placeholderPath(url.pathname);
    if (built) {
      const res = await env.ASSETS.fetch(new Request(new URL(built + url.search, url), req));
      if (res.status !== 404) return res;
    }

    const notFound = await env.ASSETS.fetch(new URL("/404.html", url));
    return new Response(notFound.body, { status: 404, headers: notFound.headers });
  },
};

export default worker;
