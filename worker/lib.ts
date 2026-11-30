const ID_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";

export function makeId(length = 20): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let out = "";
  for (const b of bytes) out += ID_ALPHABET[b % ID_ALPHABET.length];
  return out;
}

/** Parses the comma-separated DOMAINS setting. The first one is the default. */
export function parseDomains(value: string): string[] {
  return value
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
}

/** The domain a request is for: the configured domain the hostname belongs to, else the first one. */
export function domainForHost(hostname: string, domains: string[]): string {
  const host = hostname.toLowerCase();
  return domains.find((d) => host === d || host.endsWith(`.${d}`)) ?? domains[0];
}

/**
 * Accepts "name" (uses `fallback`) or "name@domain" where domain is one of
 * `domains`. Returns "name@domain" lowercased, or null.
 */
export function normalizeAddress(input: string, domains: string[], fallback = domains[0]): string | null {
  let value: string;
  try {
    value = decodeURIComponent(input).trim().toLowerCase();
  } catch {
    return null; // malformed percent-encoding
  }
  const [local, host] = value.includes("@") ? value.split("@") : [value, fallback];
  if (!host || !domains.includes(host)) return null;
  if (!/^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?$/.test(local)) return null;
  return `${local}@${host}`;
}

export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&zwnj;|&#8204;|‌|͏/gi, "");
}

export function makePreview(text: string, html: string): string {
  const source = text.trim() ? text : htmlToText(html);
  return source.replace(/\s+/g, " ").trim().slice(0, 180);
}

// ---------------------------------------------------------------------------
// One-time code extraction
//
// Every plausible token is collected and scored, and the best one wins if it
// clears a threshold. Signals: how the HTML presents it (a <code> element,
// letter-spacing, monospace, big bold text), whether it sits on its own line,
// and how close it is to words like "code". Numbers inside URLs, email
// addresses, prices, dates, postal addresses and order numbers are ignored or
// penalised.
// ---------------------------------------------------------------------------

// A token must not touch letters, digits or URL/number punctuation on either side.
const B = String.raw`(?<![A-Za-z0-9_.,/=&?%#$€£¥@+-]|\d:)`;
const A = String.raw`(?![A-Za-z0-9_%@]|[.,:/-][A-Za-z0-9])`;
const CANDIDATE = new RegExp(
  [
    String.raw`\b[A-Z]{1,2}-(\d{4,8})${A}`, // G-123456
    `${B}(\\d(?: \\d){3,7})${A}`, // 5 3 0 7 1 8
    `${B}(\\d{3}[ -]\\d{3}|\\d{4}[ -]\\d{4})${A}`, // 530-718, 1234 5678
    `${B}(\\d{4,8})${A}`, // 530718
    `${B}((?=[A-Z0-9-]*\\d)(?=[A-Z0-9-]*[A-Z])[A-Z0-9]{3,5}-[A-Z0-9]{3,5})${A}`, // QKZM-7R2P
    `${B}((?=[A-Z0-9]*\\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{6,8})${A}`, // X7K9P2
  ].join("|"),
  "g",
);

const STRONG_KW = /\b(code|otp|passcode|pin|one[- ]time|verification|security code|2fa|mfa)\b/i;
const WEAK_KW = /\b(verify|log ?in|sign[- ]?in|sign[- ]?up|confirm|enter|use|copy|paste|token)\b/i;
const NOT_A_CODE_BEFORE =
  /(#|№|\bno\.?|\bnumber|\border|\binvoice|\bticket|\bref(erence)?|\baccount|\bacct|\bphone|\btel|\bfax|\bcall|\bsuite|\bunit|\bbox|\bstreet|\bst\.|\bave(nue)?|\broad|\brd\.|\bcard ending( in)?|\bending in|\bx{2,})\s*:?\s*$/i;
const UNIT_AFTER =
  /^\s*(%|px|pt|em|usd|eur|gbp|inr|mb|gb|kb|tb|am|pm|hrs?|hours?|mins?|minutes?|secs?|seconds?|days?|weeks?|months?|years?|times|people|users|items|points|followers)\b/i;

const normalizeCode = (v: string) => v.replace(/^[A-Z]{1,2}-(?=\d)/, "").replace(/[\s]/g, "");

function stripNoise(s: string): string {
  return s
    .replace(/https?:\/\/[^\s<>"')\]]+/gi, " ")
    .replace(/\bwww\.[^\s<>"')\]]+/gi, " ")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, " ")
    .replace(/\b[0-9a-f]{16,}\b/gi, " "); // long hex ids/hashes
}

/** Codes the HTML visibly presents as codes, mapped to a bonus. */
function emphasisedInHtml(html: string): Map<string, number> {
  const out = new Map<string, number>();
  const re = /<(code|kbd|samp|pre|tt|strong|b|span|td|div|p|h[1-6]|font|a)\b([^>]*)>\s*([^<]{3,32}?)\s*<\/\1>/gi;
  for (const m of html.matchAll(re)) {
    const tag = m[1].toLowerCase();
    const attrs = m[2].toLowerCase();
    const inner = m[3].replace(/&nbsp;|&#160;/g, " ").trim();
    if (!/^([A-Z]{1,2}-)?[A-Z0-9](?:[A-Z0-9 -]*[A-Z0-9])?$/.test(inner)) continue;
    const value = normalizeCode(inner);
    if (!/\d/.test(value) || value.length < 4 || value.length > 9) continue;
    if (/^[A-Z]+$/.test(value)) continue;
    let bonus = 0;
    if (["code", "kbd", "samp", "pre", "tt"].includes(tag)) bonus = 6;
    if (/letter-spacing|monospace|courier|consolas|menlo/.test(attrs)) bonus = Math.max(bonus, 6);
    const size = attrs.match(/font-size:\s*(\d+)/);
    if (size && Number(size[1]) >= 18) bonus = Math.max(bonus, 4);
    if (/font-weight:\s*(bold|[6-9]00)/.test(attrs) || ["strong", "b", "h1", "h2", "h3"].includes(tag)) bonus = Math.max(bonus, 3);
    if (bonus) out.set(value, Math.max(out.get(value) ?? 0, bonus));
  }
  return out;
}

type Scored = { value: string; score: number; index: number };

function scoreIn(hay: string, source: "subject" | "body", emphasis: Map<string, number>): Scored[] {
  const found: Scored[] = [];
  for (const m of hay.matchAll(CANDIDATE)) {
    const raw = m.slice(1).find(Boolean)!;
    const value = normalizeCode(raw);
    const index = m.index ?? 0;
    const before = hay.slice(Math.max(0, index - 90), index);
    const near = before.slice(-35);
    const after = hay.slice(index + m[0].length, index + m[0].length + 40);
    let score = 0;

    if (STRONG_KW.test(near)) score += 5;
    else if (STRONG_KW.test(before)) score += 3;
    else if (STRONG_KW.test(after)) score += 3;
    if (/^\s*(is|are) your\b/i.test(after)) score += 2; // "123456 is your Instagram code"
    if (WEAK_KW.test(before) || WEAK_KW.test(after)) score += 1;
    if (/\b(promo|coupon|discount|voucher|referral|gift|offer)\b/i.test(before.slice(-40) + after)) score -= 8;
    if (/^\s*(next time|for \d+%|to save|off\b|at checkout)/i.test(after)) score -= 8;
    if (/(:|\bis)\s*$/i.test(near)) score += 1;
    if (/(^|\n)[ \t]*$/.test(before) && /^[ \t]*(\n|$)/.test(after)) score += 3; // alone on its line
    if (source === "subject") score += 2;
    score += emphasis.get(value) ?? 0;

    if (NOT_A_CODE_BEFORE.test(before.slice(-25))) score -= 8;
    if (UNIT_AFTER.test(after)) score -= 8;
    if (/[$€£¥₹]\s*$/.test(near)) score -= 8;
    if (/\b[A-Z]{2}\s*$/.test(near) && /^\d{5}$/.test(value)) score -= 6; // "CA 94114"
    if (/^(19|20)\d{2}$/.test(value)) score -= 4; // years
    if (/^(\d)\1+$/.test(value) || value === "1234" || value === "123456") score -= 2;

    found.push({ value, score, index: source === "subject" ? -1 : index });
  }
  return found;
}

export function extractCode(subject: string, text: string, html: string): string | null {
  const emphasis = emphasisedInHtml(html);
  const body = stripNoise((text.trim() ? text : htmlToText(html)).slice(0, 8000));
  const candidates = [...scoreIn(stripNoise(subject), "subject", emphasis), ...scoreIn(body, "body", emphasis)];

  // A code the HTML clearly presents but the text part lacks still counts.
  for (const [value, bonus] of emphasis) {
    if (!candidates.some((c) => c.value === value)) candidates.push({ value, score: bonus, index: Number.MAX_SAFE_INTEGER });
  }

  // The same value seen in several places (subject + body) is more likely the code.
  const best = new Map<string, Scored>();
  for (const c of candidates) {
    const prev = best.get(c.value);
    if (!prev) best.set(c.value, { ...c });
    else best.set(c.value, { value: c.value, score: Math.max(prev.score, c.score) + 1, index: Math.min(prev.index, c.index) });
  }

  const winner = [...best.values()].sort((a, b) => b.score - a.score || a.index - b.index)[0];
  return winner && winner.score >= 5 ? winner.value : null;
}

const ACTION_WORDS = /(verify|verification|confirm|activate|sign[- ]?in|log[- ]?in|magic|reset|join|accept|continue|get started|validate)/i;

/** Returns the most likely call-to-action links (verify/confirm/sign-in). */
export function extractLinks(html: string, text: string): { url: string; label: string }[] {
  const found: { url: string; label: string; score: number }[] = [];
  const seen = new Set<string>();
  const add = (url: string, label: string) => {
    const clean = url.replace(/&amp;/g, "&").trim();
    if (!/^https?:\/\//i.test(clean) || seen.has(clean)) return;
    if (/unsubscribe|preferences|privacy|terms|facebook|twitter|instagram|linkedin|youtube/i.test(clean + label)) return;
    seen.add(clean);
    const score = (ACTION_WORDS.test(label) ? 2 : 0) + (ACTION_WORDS.test(clean) ? 1 : 0);
    if (score > 0) found.push({ url: clean, label: label.replace(/\s+/g, " ").trim().slice(0, 80), score });
  };

  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    add(m[1], m[2].replace(/<[^>]+>/g, " "));
  }
  for (const m of text.matchAll(/https?:\/\/[^\s<>()"']+/g)) {
    const idx = m.index ?? 0;
    add(m[0], text.slice(Math.max(0, idx - 60), idx));
  }
  return found.sort((a, b) => b.score - a.score).slice(0, 3).map(({ url, label }) => ({ url, label }));
}
