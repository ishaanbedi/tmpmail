import PostalMime, { type Email as ParsedEmail } from "postal-mime";
import type { Env } from "./index";
import { domainForHost, normalizeAddress, parseDomains } from "./lib";

// Data access shared by the HTTP API and the MCP server.

export type Row = {
  id: string;
  address: string;
  from_addr: string;
  from_name: string;
  subject: string;
  preview: string;
  code: string | null;
  size: number;
  attachments: number;
  is_read: number;
  received_at: number;
  expires_at: number;
};

export const toMeta = (r: Row) => ({
  id: r.id,
  address: r.address,
  from: r.from_addr,
  fromName: r.from_name,
  subject: r.subject,
  preview: r.preview,
  code: r.code,
  size: r.size,
  attachments: r.attachments,
  read: r.is_read === 1,
  receivedAt: r.received_at,
  expiresAt: r.expires_at,
});

/** Normalises an address from a web request; a bare name uses the domain of the site being visited. */
export function addressFor(env: Env, url: string, raw: string): string | null {
  const domains = parseDomains(env.DOMAINS);
  return normalizeAddress(raw, domains, domainForHost(new URL(url).hostname, domains));
}

export const rawKey = (id: string) => `raw/${id}.eml`;

export const hub = (env: Env, address: string) => env.HUB.get(env.HUB.idFromName(address));

/** Push an update to every open tab on this inbox. Never fails the caller. */
export async function notify(env: Env, address: string, event: { type: "new" | "changed"; id?: string }) {
  try {
    await hub(env, address).notify(event);
  } catch (err) {
    console.error("notify failed", err);
  }
}

export async function loadParsed(env: Env, id: string): Promise<{ row: Row; parsed: ParsedEmail; raw: ArrayBuffer } | null> {
  const row = await env.DB.prepare("SELECT * FROM emails WHERE id = ? AND expires_at > ?")
    .bind(id, Date.now())
    .first<Row>();
  if (!row) return null;
  const obj = await env.RAW.get(rawKey(id));
  if (!obj) return null;
  const raw = await obj.arrayBuffer();
  const parsed = await PostalMime.parse(raw);
  return { row, parsed, raw };
}

/** Newest-first messages for an address that haven't expired. */
export async function listInbox(env: Env, address: string, limit = 100) {
  const { results } = await env.DB.prepare(
    "SELECT * FROM emails WHERE address = ? AND expires_at > ? ORDER BY received_at DESC LIMIT ?",
  )
    .bind(address, Date.now(), limit)
    .all<Row>();
  return results.map(toMeta);
}

/** Deletes one message. Returns how many rows went (0 or 1). */
export async function deleteEmail(env: Env, id: string): Promise<number> {
  const row = await env.DB.prepare("SELECT address FROM emails WHERE id = ?").bind(id).first<{ address: string }>();
  await env.RAW.delete(rawKey(id));
  const res = await env.DB.prepare("DELETE FROM emails WHERE id = ?").bind(id).run();
  if (row) await notify(env, row.address, { type: "changed", id });
  return res.meta.changes ?? 0;
}
