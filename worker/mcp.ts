import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { formatHours } from "../shared/duration";
import { ADJECTIVES, NOUNS } from "../shared/words";
import type { Env } from "./index";
import { domainForHost, extractCode, extractLinks, htmlToText, makeId, normalizeAddress, parseDomains } from "./lib";
import { allow, clientKey, RETRY_AFTER_SECONDS } from "./limits";
import { deleteEmail, listInbox, loadParsed, notify, rawKey, toMeta, type Row } from "./store";

// MCP server at /mcp (Streamable HTTP, stateless). Gives agents disposable
// inboxes: create one, sign up somewhere, wait for the email, read the code.

const MAX_WAIT_SECONDS = 120;
const MAX_TEXT_CHARS = 20_000;

const INSTRUCTIONS = `Disposable email inboxes. Every address on the domain already exists; there is no sign-up and no password.
Typical flow: create_inbox -> use the address on a website -> wait_for_email -> use the returned "code" or "links".
Inboxes are public to anyone who knows the address and messages are deleted automatically soon after they arrive, so never use them for anything sensitive or permanent.`;

const json = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] });
const slowDown = (what: string) =>
  fail(`Rate limit reached for ${what}. Wait about ${RETRY_AFTER_SECONDS} seconds before trying again.`);
const fail = (message: string) => ({ content: [{ type: "text" as const, text: message }], isError: true });
const iso = (ms: number) => new Date(ms).toISOString();
const pick = <T>(list: T[]) => list[crypto.getRandomValues(new Uint32Array(1))[0] % list.length];

const summary = (m: ReturnType<typeof toMeta>) => ({
  id: m.id,
  from: m.fromName ? `${m.fromName} <${m.from}>` : m.from,
  subject: m.subject,
  preview: m.preview,
  code: m.code,
  receivedAt: iso(m.receivedAt),
  expiresAt: iso(m.expiresAt),
  attachments: m.attachments,
});

async function fullEmail(env: Env, id: string) {
  const loaded = await loadParsed(env, id);
  if (!loaded) return null;
  const { row, parsed } = loaded;
  const html = parsed.html ?? "";
  const text = (parsed.text?.trim() ? parsed.text : htmlToText(html)).replace(/\n{3,}/g, "\n\n").trim();
  return {
    ...summary(toMeta(row)),
    to: (parsed.to ?? []).map((t) => t.address).filter(Boolean),
    code: extractCode(row.subject, parsed.text ?? "", html),
    links: extractLinks(html, parsed.text ?? ""),
    text: text.length > MAX_TEXT_CHARS ? `${text.slice(0, MAX_TEXT_CHARS)}\n[truncated]` : text,
    attachmentFiles: (parsed.attachments ?? [])
      .filter((a) => a.disposition !== "inline")
      .map((a) => ({ filename: a.filename ?? "attachment", mimeType: a.mimeType })),
  };
}

function buildServer(env: Env, request: Request, ctx: ExecutionContext) {
  const domains = parseDomains(env.DOMAINS);
  const host = new URL(request.url);
  const defaultDomain = domainForHost(host.hostname, domains);
  const ttlHours = Number(env.TTL_HOURS) || 1;
  const key = clientKey(request);
  const address = (input: string) => normalizeAddress(input, domains, defaultDomain);
  const badAddress = (input: string) =>
    fail(`"${input}" is not a valid address here. Use name@${defaultDomain} (domains: ${domains.join(", ")}).`);

  const server = new McpServer({ name: "tmpmail", version: "0.1.0" }, { instructions: INSTRUCTIONS });

  server.registerTool(
    "create_inbox",
    {
      title: "Create inbox",
      description:
        "Get a fresh disposable email address. Every address works instantly, so this just picks a hard-to-guess one (or validates the name you pass). Mail is kept for " +
        `${formatHours(ttlHours)}.`,
      inputSchema: {
        name: z
          .string()
          .optional()
          .describe("Optional part before the @ (letters, digits, . _ + -). Leave empty for a random, hard-to-guess name."),
        domain: z.enum(domains as [string, ...string[]]).optional().describe(`Defaults to ${defaultDomain}.`),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ name, domain }) => {
      const local = name?.trim() || `${pick(ADJECTIVES)}-${pick(NOUNS)}-${makeId(6)}`;
      const addr = normalizeAddress(`${local}@${domain ?? defaultDomain}`, domains);
      if (!addr) return badAddress(local);
      return json({
        address: addr,
        webUrl: `${host.origin}/inbox/${addr.split("@")[0]}`,
        keepsMailFor: formatHours(ttlHours),
        next: "Use the address, then call wait_for_email with it.",
      });
    },
  );

  server.registerTool(
    "list_emails",
    {
      title: "List emails",
      description: "List messages in an inbox, newest first, with any detected one-time code.",
      inputSchema: { address: z.string().describe("The inbox address, e.g. name@" + defaultDomain) },
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      const addr = address(args.address);
      if (!addr) return badAddress(args.address);
      const emails = await listInbox(env, addr, 50);
      return json({ address: addr, count: emails.length, emails: emails.map(summary) });
    },
  );

  server.registerTool(
    "read_email",
    {
      title: "Read email",
      description: "Read one message: plain text body, detected verification code, likely action links (verify / sign in) and attachment names.",
      inputSchema: { id: z.string().describe("Message id from list_emails or wait_for_email") },
      annotations: { readOnlyHint: true },
    },
    async ({ id }) => {
      const email = await fullEmail(env, id);
      return email ? json(email) : fail("No message with that id (it may have expired or been deleted).");
    },
  );

  server.registerTool(
    "wait_for_email",
    {
      title: "Wait for email",
      description:
        "Wait until a new message arrives in an inbox and return it in full, including the verification code and action links. " +
        "Returns the oldest message received after `since` that matches the filters. Call it right after triggering the email.",
      inputSchema: {
        address: z.string().describe("The inbox address"),
        timeout_seconds: z
          .number()
          .int()
          .min(1)
          .max(MAX_WAIT_SECONDS)
          .default(60)
          .describe(`How long to wait (max ${MAX_WAIT_SECONDS}).`),
        since: z
          .string()
          .optional()
          .describe("Only messages received after this ISO time. Defaults to 10 minutes ago, so mail that arrived just before this call still counts."),
        from_contains: z.string().optional().describe("Only messages whose sender contains this text (case-insensitive)"),
        subject_contains: z.string().optional().describe("Only messages whose subject contains this text (case-insensitive)"),
        exclude_ids: z.array(z.string()).optional().describe("Skip these message ids (e.g. ones you already handled)"),
      },
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      const addr = address(args.address);
      if (!addr) return badAddress(args.address);
      if (!(await allow(env, key, "WAIT_LIMIT"))) return slowDown("wait_for_email");
      const sinceMs = args.since ? Date.parse(args.since) : Date.now() - 10 * 60_000;
      if (Number.isNaN(sinceMs)) return fail(`"since" must be an ISO date, got "${args.since}".`);
      const from = args.from_contains?.toLowerCase();
      const subject = args.subject_contains?.toLowerCase();
      const skip = new Set(args.exclude_ids ?? []);
      const deadline = Date.now() + args.timeout_seconds * 1000;

      for (;;) {
        const { results } = await env.DB.prepare(
          "SELECT * FROM emails WHERE address = ? AND received_at > ? AND expires_at > ? ORDER BY received_at ASC LIMIT 50",
        )
          .bind(addr, sinceMs, Date.now())
          .all<Row>();
        const match = results.find(
          (r) =>
            !skip.has(r.id) &&
            (!from || `${r.from_name} ${r.from_addr}`.toLowerCase().includes(from)) &&
            (!subject || r.subject.toLowerCase().includes(subject)),
        );
        if (match) {
          const email = await fullEmail(env, match.id);
          if (email) return json(email);
        }
        if (Date.now() >= deadline) {
          return json({ address: addr, received: null, message: `No matching email after ${args.timeout_seconds}s. Call again to keep waiting.` });
        }
        await new Promise((r) => setTimeout(r, 2000));
      }
    },
  );

  server.registerTool(
    "delete_email",
    {
      title: "Delete email",
      description: "Delete one message.",
      inputSchema: { id: z.string() },
      annotations: { destructiveHint: true, idempotentHint: true },
    },
    async ({ id }) => {
      if (!(await allow(env, key, "DELETE_LIMIT"))) return slowDown("deletes");
      return json({ deleted: await deleteEmail(env, id) });
    },
  );

  server.registerTool(
    "delete_inbox",
    {
      title: "Delete inbox",
      description: "Delete every message in an inbox. Do this when you are done with it.",
      inputSchema: { address: z.string() },
      annotations: { destructiveHint: true, idempotentHint: true },
    },
    async (args) => {
      const addr = address(args.address);
      if (!addr) return badAddress(args.address);
      if (!(await allow(env, key, "DELETE_LIMIT"))) return slowDown("deletes");
      const { results } = await env.DB.prepare("SELECT id FROM emails WHERE address = ?").bind(addr).all<{ id: string }>();
      if (results.length) {
        await env.RAW.delete(results.map((r) => rawKey(r.id)));
        await env.DB.prepare("DELETE FROM emails WHERE address = ?").bind(addr).run();
        ctx.waitUntil(notify(env, addr, { type: "changed" }));
      }
      return json({ address: addr, deleted: results.length });
    },
  );

  return server;
}

export async function handleMcp(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (!(await allow(env, clientKey(request), "API_LIMIT"))) {
    return Response.json(
      { jsonrpc: "2.0", error: { code: -32000, message: "Too many requests. Slow down a little." }, id: null },
      { status: 429, headers: { "Retry-After": String(RETRY_AFTER_SECONDS) } },
    );
  }

  // Stateless: a fresh server per request, plain JSON responses (no sessions, no SSE).
  const server = buildServer(env, request, ctx);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  const response = await transport.handleRequest(request);
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(response.body, { status: response.status, headers });
}
