import { Hono } from "hono";
import PostalMime, { type Email as ParsedEmail } from "postal-mime";
import { addressFor, deleteEmail, hub, listInbox, loadParsed, notify, rawKey, toMeta } from "./store";
import { handleMcp } from "./mcp";
import { allow, clientKey, tooMany } from "./limits";
import { InboxHub } from "./hub";
import { RateLimiter } from "./limiter";
import { domainForHost, extractCode, extractLinks, makeId, makePreview, normalizeAddress, parseDomains } from "./lib";

export { InboxHub, RateLimiter };

export interface Env {
  DB: D1Database;
  RAW: R2Bucket;
  ASSETS: Fetcher;
  /** Every API, socket and MCP request, per client. */
  API_LIMIT: RateLimit;
  /** Exact counters for deletes, waits and inbound mail (see worker/limits.ts). */
  LIMITER: DurableObjectNamespace<RateLimiter>;
  HUB: DurableObjectNamespace<InboxHub>;
  /** Comma-separated domains this deployment receives mail for. The first is the default. */
  DOMAINS: string;
  TTL_HOURS: string;
  MAX_EMAIL_MB: string;
}

/** Most messages one inbox keeps at once; more are rejected until some expire. */
const MAX_PER_INBOX = 200;

const BLOCKED_EXTENSIONS = [".exe", ".bat", ".cmd", ".scr", ".pif", ".com", ".vbs", ".js", ".wsh", ".ps1", ".msi", ".jar"];

/** GET /api/live/:address with Upgrade: websocket. Handled outside Hono so the 101 response is passed through untouched. */
async function handleLive(request: Request, env: Env, raw: string): Promise<Response> {
  if (!(await allow(env, clientKey(request), "API_LIMIT"))) return tooMany();
  if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
    return Response.json({ error: "Expected a WebSocket" }, { status: 426 });
  }
  // Only our own pages may open a socket (blocks cross-site WebSocket hijacking).
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  const address = addressFor(env, request.url, raw);
  if (!address) return Response.json({ error: "Invalid address" }, { status: 400 });
  return hub(env, address).fetch(request);
}

const app = new Hono<{ Bindings: Env }>().basePath("/api");

// Per-client rate limits: stop bulk scraping of inboxes and mass deletion.
app.use("*", async (c, next) => {
  const limits = c.req.method === "DELETE" ? (["API_LIMIT", "DELETE_LIMIT"] as const) : (["API_LIMIT"] as const);
  if (!(await allow(c.env, clientKey(c.req.raw), ...limits))) return tooMany();
  await next();
});

app.use("*", async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "no-referrer");
  if (!c.res.headers.has("Content-Security-Policy")) {
    c.header("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
  }
});

app.get("/config", (c) =>
  c.json({ domain: domainForHost(new URL(c.req.url).hostname, parseDomains(c.env.DOMAINS)), ttlHours: Number(c.env.TTL_HOURS) || 1 }),
);

app.get("/inbox/:address", async (c) => {
  const address = addressFor(c.env, c.req.url, c.req.param("address"));
  if (!address) return c.json({ error: "Invalid address" }, 400);
return c.json({ address, emails: await listInbox(c.env, address) });
});

app.delete("/inbox/:address", async (c) => {
  const address = addressFor(c.env, c.req.url, c.req.param("address"));
  if (!address) return c.json({ error: "Invalid address" }, 400);
  const { results } = await c.env.DB.prepare("SELECT id FROM emails WHERE address = ?").bind(address).all<{ id: string }>();
  if (results.length) {
    await c.env.RAW.delete(results.map((r) => rawKey(r.id)));
    await c.env.DB.prepare("DELETE FROM emails WHERE address = ?").bind(address).run();
    c.executionCtx.waitUntil(notify(c.env, address, { type: "changed" }));
  }
  return c.json({ deleted: results.length });
});

app.get("/email/:id", async (c) => {
  const id = c.req.param("id");
  const loaded = await loadParsed(c.env, id);
  if (!loaded) return c.json({ error: "Not found" }, 404);
  const { row, parsed } = loaded;

  const attachments = (parsed.attachments ?? []).map((a, idx) => ({
    idx,
    filename: a.filename || `attachment-${idx + 1}`,
    mimeType: a.mimeType,
    size: typeof a.content === "string" ? a.content.length : a.content.byteLength,
    inline: a.disposition === "inline" && !!a.contentId,
    contentId: a.contentId?.replace(/^<|>$/g, "") ?? null,
  }));

  // Point inline cid: images at our attachment endpoint so they render.
  let html = parsed.html ?? "";
  for (const a of attachments) {
    if (a.contentId) {
      html = html.split(`cid:${a.contentId}`).join(`/api/email/${id}/attachments/${a.idx}`);
    }
  }

  const text = parsed.text ?? "";

  // Re-run extraction so older rows benefit from extractor improvements.
  const code = extractCode(row.subject, text, parsed.html ?? "");
  if (code !== row.code) {
    row.code = code;
    c.executionCtx.waitUntil(c.env.DB.prepare("UPDATE emails SET code = ? WHERE id = ?").bind(code, row.id).run());
  }

  return c.json({
    ...toMeta(row),
    to: (parsed.to ?? []).map((t) => t.address).filter(Boolean),
    replyTo: parsed.replyTo?.[0]?.address ?? null,
    text,
    html,
    headers: (parsed.headers ?? []).map((h) => ({ key: h.key, value: h.value })),
    attachments,
    links: extractLinks(html, text),
  });
});

app.post("/email/:id/read", async (c) => {
  await c.env.DB.prepare("UPDATE emails SET is_read = 1 WHERE id = ?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});

app.delete("/email/:id", async (c) => {
  return c.json({ deleted: await deleteEmail(c.env, c.req.param("id")) });
});

app.get("/email/:id/raw", async (c) => {
  const id = c.req.param("id");
  const row = await c.env.DB.prepare("SELECT id FROM emails WHERE id = ? AND expires_at > ?").bind(id, Date.now()).first();
  const obj = row ? await c.env.RAW.get(rawKey(id)) : null;
  if (!obj) return c.json({ error: "Not found" }, 404);
  return new Response(obj.body, {
    headers: {
      "Content-Type": "message/rfc822",
      "Content-Disposition": `attachment; filename="${id}.eml"`,
      "Cache-Control": "no-store",
    },
  });
});

app.get("/email/:id/attachments/:idx", async (c) => {
  const loaded = await loadParsed(c.env, c.req.param("id"));
  const att = loaded?.parsed.attachments?.[Number(c.req.param("idx"))];
  if (!att) return c.json({ error: "Not found" }, 404);
  const isImage = /^image\/(png|jpe?g|gif|webp|avif)$/i.test(att.mimeType);
  const filename = (att.filename || "attachment").replace(/["\r\n]/g, "");
  return new Response(att.content as BodyInit, {
    headers: {
      // Only images may render inline; everything else downloads, and
      // nothing is ever served as HTML from our origin.
      "Content-Type": isImage ? att.mimeType : "application/octet-stream",
      "Content-Disposition": `${isImage ? "inline" : "attachment"}; filename="${filename}"`,
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "private, max-age=3600",
    },
  });
});

app.get("/health", (c) => c.json({ ok: true }));

app.notFound((c) => c.json({ error: "Not found" }, 404));

async function handleEmail(message: ForwardableEmailMessage, env: Env) {
  const maxBytes = (Number(env.MAX_EMAIL_MB) || 15) * 1024 * 1024;
  if (message.rawSize > maxBytes) {
    message.setReject("Message too large");
    return;
  }

  const address = normalizeAddress(message.to, parseDomains(env.DOMAINS));
  if (!address) {
    message.setReject("Unknown recipient");
    return;
  }

  // Stop one inbox being flooded (and the database with it).
  if (!(await allow(env, address, "INBOUND_LIMIT"))) {
    message.setReject("Too many messages for this address, try again later");
    return;
  }
  const stored = await env.DB.prepare("SELECT COUNT(*) AS n FROM emails WHERE address = ? AND expires_at > ?")
    .bind(address, Date.now())
    .first<{ n: number }>();
  if ((stored?.n ?? 0) >= MAX_PER_INBOX) {
    message.setReject("Mailbox full");
    return;
  }

  const raw = await new Response(message.raw).arrayBuffer();
  let parsed: ParsedEmail;
  try {
    parsed = await PostalMime.parse(raw);
  } catch (err) {
    console.error("MIME parse failed", err);
    return;
  }

  const blocked = (parsed.attachments ?? []).some((a) =>
    BLOCKED_EXTENSIONS.some((ext) => (a.filename ?? "").toLowerCase().endsWith(ext)),
  );
  if (blocked) {
    message.setReject("Executable attachments are not accepted");
    return;
  }

  const id = makeId();
  const now = Date.now();
  const ttlMs = (Number(env.TTL_HOURS) || 1) * 3600 * 1000;
  const subject = (parsed.subject ?? "").slice(0, 500);
  const text = parsed.text ?? "";
  const html = parsed.html ?? "";
  const fromName = parsed.from?.name ?? "";
  const fromAddr = parsed.from?.address || message.from;

  await env.RAW.put(rawKey(id), raw, { httpMetadata: { contentType: "message/rfc822" } });
  await env.DB.prepare(
    `INSERT INTO emails (id, address, from_addr, from_name, subject, preview, code, size, attachments, received_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      address,
      fromAddr.slice(0, 320),
      fromName.slice(0, 200),
      subject,
      makePreview(text, html),
      extractCode(subject, text, html),
      raw.byteLength,
      (parsed.attachments ?? []).filter((a) => a.disposition !== "inline").length,
      now,
      now + ttlMs,
    )
    .run();
  await notify(env, address, { type: "new", id });
}

async function sweep(env: Env) {
  const now = Date.now();
  for (;;) {
    const { results } = await env.DB.prepare("SELECT id FROM emails WHERE expires_at <= ? LIMIT 500").bind(now).all<{ id: string }>();
    if (!results.length) break;
    await env.RAW.delete(results.map((r) => rawKey(r.id)));
    const ids = results.map((r) => r.id);
    await env.DB.prepare(`DELETE FROM emails WHERE id IN (${ids.map(() => "?").join(",")})`).bind(...ids).run();
    if (results.length < 500) break;
  }
}

export default {
  fetch(request, env, ctx) {
    const live = new URL(request.url).pathname.match(/^\/api\/live\/([^/]+)$/);
    if (live) return handleLive(request, env, live[1]);
    if (new URL(request.url).pathname === "/mcp") return handleMcp(request, env, ctx);
    return app.fetch(request, env, ctx);
  },
  async email(message, env) {
    await handleEmail(message, env);
  },
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(sweep(env));
  },
} satisfies ExportedHandler<Env>;
