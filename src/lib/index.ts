import { ADJECTIVES, NOUNS } from "../../shared/words";
export type EmailMeta = {
  id: string;
  address: string;
  from: string;
  fromName: string;
  subject: string;
  preview: string;
  code: string | null;
  size: number;
  attachments: number;
  read: boolean;
  receivedAt: number;
  expiresAt: number;
};

export type Attachment = {
  idx: number;
  filename: string;
  mimeType: string;
  size: number;
  inline: boolean;
  contentId: string | null;
};

export type EmailDetail = EmailMeta & {
  to: string[];
  replyTo: string | null;
  text: string;
  html: string;
  headers: { key: string; value: string }[];
  attachments: Attachment[];
  links: { url: string; label: string }[];
};

export type Config = { domain: string; ttlHours: number };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, init);
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json() as Promise<T>;
}

export const api = {
  config: () => request<Config>("/config"),
  inbox: (address: string) => request<{ address: string; emails: EmailMeta[] }>(`/inbox/${encodeURIComponent(address)}`),
  email: (id: string) => request<EmailDetail>(`/email/${id}`),
  markRead: (id: string) => request(`/email/${id}/read`, { method: "POST" }),
  deleteEmail: (id: string) => request(`/email/${id}`, { method: "DELETE" }),
  clearInbox: (address: string) => request(`/inbox/${encodeURIComponent(address)}`, { method: "DELETE" }),
};

const pick = <T,>(list: T[]) => list[crypto.getRandomValues(new Uint32Array(1))[0] % list.length];

export function randomLocalPart(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 90 + 10;
  return `${pick(ADJECTIVES)}-${pick(NOUNS)}-${n}`;
}

export function isValidLocalPart(value: string): boolean {
  return /^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?$/.test(value);
}

export function sanitizeLocalPart(value: string): string {
  return value.toLowerCase().replace(/@.*$/, "").replace(/[^a-z0-9._+-]/g, "").slice(0, 64);
}

export function relativeTime(ts: number, now = Date.now()): string {
  const diff = Math.max(0, now - ts);
  const s = Math.floor(diff / 1000);
  if (s < 45) return "Just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${Math.max(1, m)}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function timeLeft(ts: number, now = Date.now()): string {
  const diff = ts - now;
  if (diff <= 0) return "Expired";
  const m = Math.ceil(diff / 60000);
  if (m < 60) return `${m}m left`;
  return `${Math.round(m / 60)}h left`;
}

export function fullDate(ts: number): string {
  return new Date(ts).toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function initials(name: string, email: string): string {
  const source = name.trim() || email.split("@")[0];
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

const STORAGE_KEY = "tmpmail:addresses";

export function loadHistory(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string" && isValidLocalPart(x)).slice(0, 8) : [];
  } catch {
    return [];
  }
}

export function saveHistory(list: string[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, 8)));
  } catch {
    /* storage unavailable */
  }
}

export async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}
