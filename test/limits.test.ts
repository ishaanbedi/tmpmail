import { test } from "node:test";
import assert from "node:assert/strict";
import { allow, clientKey } from "../worker/limits.ts";

const req = (ip?: string) => new Request("https://x.test/", { headers: ip ? { "cf-connecting-ip": ip } : {} });

test("IPv4 clients are keyed by address", () => {
  assert.equal(clientKey(req("203.0.113.7")), "203.0.113.7");
  assert.equal(clientKey(req()), "local");
});

test("IPv6 clients are keyed by their /64", () => {
  const a = clientKey(req("2a02:8086:d0b:dd80:20c2:f57d:3e3d:1091"));
  const b = clientKey(req("2a02:8086:0d0b:dd80::1"));
  assert.equal(a, "2a02:8086:d0b:dd80::/64");
  assert.equal(a, b);
  assert.notEqual(a, clientKey(req("2a02:8086:d0b:dd81::1")));
  assert.equal(clientKey(req("::1")), "0:0:0:0::/64");
});

test("allow checks every named limit and tolerates missing bindings", async () => {
  const seen: string[] = [];
  const hits = new Map<string, number>();
  // Fake LIMITER namespace: counts per key + name, like the Durable Object.
  const LIMITER = {
    idFromName: (key: string) => key,
    get: (key: string) => ({
      hit: async (name: string, max: number) => {
        seen.push(`${key}:${name}`);
        const n = (hits.get(`${key}:${name}`) ?? 0) + 1;
        hits.set(`${key}:${name}`, n);
        return n <= max;
      },
    }),
  };
  const API_LIMIT = { limit: async () => ({ success: true }) };
  const env = { LIMITER, API_LIMIT } as never;

  assert.equal(await allow({}, "k", "API_LIMIT", "DELETE_LIMIT"), true); // no bindings: never blocks
  for (let i = 0; i < 20; i++) assert.equal(await allow(env, "c1", "API_LIMIT", "DELETE_LIMIT"), true);
  assert.equal(await allow(env, "c1", "API_LIMIT", "DELETE_LIMIT"), false); // 21st delete in a minute
  assert.equal(await allow(env, "c2", "DELETE_LIMIT"), true); // other clients unaffected
  assert.equal(await allow(env, "c1", "WAIT_LIMIT"), true); // separate counter per limit
  assert.ok(seen.includes("c1:WAIT_LIMIT"));
});
