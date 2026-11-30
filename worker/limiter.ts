import { DurableObject } from "cloudflare:workers";

/** One instance per key. Sliding-window counters, held in memory. */
export class RateLimiter extends DurableObject<Record<string, never>> {
  private hits = new Map<string, number[]>();

  /** Records a hit and says whether it was within the limit. */
  hit(name: string, max: number, windowSeconds: number): boolean {
    const now = Date.now();
    const recent = (this.hits.get(name) ?? []).filter((t) => now - t < windowSeconds * 1000);
    const ok = recent.length < max;
    if (ok) recent.push(now);
    this.hits.set(name, recent);
    return ok;
  }
}
