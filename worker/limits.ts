import type { RateLimiter } from "./limiter";

// Rate limiting, shared by the API, live sockets, MCP and inbound mail.
//
// Two kinds of limit:
// - API_LIMIT uses Cloudflare's rate-limit binding (see "ratelimits" in
//   wrangler.jsonc). It's free and fast but approximate: counters live on
//   each server, so a client spreading requests over many connections gets
//   some extra through. Fine for plain reads.
// - The limits in EXACT_LIMITS are counted in a Durable Object, one per
//   client (or per address for inbound mail), so they hold no matter how
//   requests are spread. Used for the things worth protecting: deletes,
//   long-held waits and incoming mail.

/** Exact limits: [max requests, window in seconds]. */
export const EXACT_LIMITS = {
  /** Deletes (API and MCP), per client. */
  DELETE_LIMIT: [20, 60],
  /** MCP wait_for_email calls, which hold a request open, per client. */
  WAIT_LIMIT: [10, 60],
  /** Incoming messages, per recipient address. */
  INBOUND_LIMIT: [30, 60],
} as const satisfies Record<string, readonly [number, number]>;

export type LimitName = "API_LIMIT" | keyof typeof EXACT_LIMITS;

type Limiters = {
  API_LIMIT?: RateLimit;
  LIMITER?: DurableObjectNamespace<RateLimiter>;
};

/**
 * A stable key for the client. IPv6 users usually get a whole /64, so
 * limiting single addresses would let them rotate freely; key on the /64.
 */
export function clientKey(request: Request): string {
  const ip = request.headers.get("cf-connecting-ip") ?? "local";
  if (!ip.includes(":")) return ip;
  const groups = expandIPv6(ip);
  return groups ? `${groups.slice(0, 4).join(":")}::/64` : ip;
}

function expandIPv6(ip: string): string[] | null {
  const [head, tail = ""] = ip.split("::");
  const a = head ? head.split(":") : [];
  const b = ip.includes("::") ? (tail ? tail.split(":") : []) : [];
  if (b.some((g) => g.includes(".")) || a.some((g) => g.includes("."))) return null; // IPv4-mapped: rare, use as is
  const missing = 8 - a.length - b.length;
  if (missing < 0 || (!ip.includes("::") && missing !== 0)) return null;
  return [...a, ...Array(missing).fill("0"), ...b].map((g) => g.toLowerCase().replace(/^0+(?=.)/, ""));
}

async function check(env: Limiters, key: string, name: LimitName): Promise<boolean> {
  if (name === "API_LIMIT") {
    return env.API_LIMIT ? (await env.API_LIMIT.limit({ key })).success : true;
  }
  if (!env.LIMITER) return true;
  const [max, windowSeconds] = EXACT_LIMITS[name];
  try {
    return await env.LIMITER.get(env.LIMITER.idFromName(key)).hit(name, max, windowSeconds);
  } catch (err) {
    console.error("rate limiter unavailable", err);
    return true; // never lock everyone out because the counter hiccuped
  }
}

/**
 * True when every named limit still has room for `key`. A missing binding
 * (e.g. an older config) never blocks. All limits are counted, even after
 * one fails, so a client hammering one route can't dodge the others.
 */
export async function allow(env: Limiters, key: string, ...names: LimitName[]): Promise<boolean> {
  const results = await Promise.all(names.map((n) => check(env, key, n)));
  return results.every(Boolean);
}

export const RETRY_AFTER_SECONDS = 60;

/** Standard 429 for HTTP routes. */
export function tooMany(): Response {
  return Response.json(
    { error: "Too many requests. Slow down a little." },
    { status: 429, headers: { "Retry-After": String(RETRY_AFTER_SECONDS), "Cache-Control": "no-store" } },
  );
}
