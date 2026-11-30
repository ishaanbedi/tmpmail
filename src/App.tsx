import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bot, Info, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  api,
  copyText,
  isValidLocalPart,
  loadHistory,
  randomLocalPart,
  saveHistory,
  type Config,
  type EmailDetail,
  type EmailMeta,
} from "@/lib";
import { cn } from "@/lib/utils";
import { CopyButton, IconButton } from "./components/actions";
import { AddressPanel, type LiveState } from "./components/AddressPanel";
import { AgentDialog } from "./components/AgentDialog";
import { InfoDialog, hasSeenIntro, markIntroSeen } from "./components/InfoDialog";
import { MessageList } from "./components/MessageList";
import { Reader } from "./components/Reader";

// Fallback polling, used only while the live WebSocket is down.
const POLL_MS = 4000;
// Safety-net refresh while the socket is up (covers a missed push).
const LIVE_SAFETY_MS = 60_000;
const DEFAULT_TTL_HOURS = 1;
const REPO_URL = "https://github.com/ishaanbedi/tmpmail";

/** GitHub's mark (lucide no longer ships brand icons). */
function GitHubMark() {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden className="size-4">
      <path d="M8 0c4.42 0 8 3.58 8 8a8.01 8.01 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z" />
    </svg>
  );
}

function localFromPath(): string | null {
  const match = window.location.pathname.match(/^\/inbox\/([^/]+)\/?$/);
  if (!match) return null;
  const value = decodeURIComponent(match[1]).toLowerCase().replace(/@.*$/, "");
  return isValidLocalPart(value) ? value : null;
}

// The active address lives in sessionStorage: it survives a refresh in the
// same tab, but every new tab, window or private session starts fresh.
// Older addresses stay reachable from the Recent menu (localStorage).
const SESSION_KEY = "tmpmail:current";

function sessionLocal(): string | null {
  try {
    const value = sessionStorage.getItem(SESSION_KEY);
    return value && isValidLocalPart(value) ? value : null;
  } catch {
    return null;
  }
}

function initialLocal(): string {
  return localFromPath() ?? sessionLocal() ?? randomLocalPart();
}

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

const isWide = () => window.matchMedia("(min-width: 768px)").matches;

export function App() {
  return (
    <TooltipProvider delayDuration={400} skipDelayDuration={300}>
      <Mailbox />
      <Toaster position="bottom-right" duration={2200} />
    </TooltipProvider>
  );
}

function Mailbox() {
  const [config, setConfig] = useState<Config | null>(null);
  const [local, setLocal] = useState(initialLocal);
  const [history, setHistory] = useState<string[]>(loadHistory);
  const [emails, setEmails] = useState<EmailMeta[]>([]);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [loadingList, setLoadingList] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<EmailDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [live, setLive] = useState<LiveState>("connecting");
  // tmpmail.lol/#mcp opens the agent setup straight away (handy for links from the README).
  const [agentOpen, setAgentOpen] = useState(() => window.location.hash === "#mcp");
  const [infoOpen, setInfoOpen] = useState(() => window.location.hash !== "#mcp" && !hasSeenIntro());
  const [confirmClear, setConfirmClear] = useState(false);
  const knownIds = useRef<Set<string> | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Until /api/config answers, guess from the hostname (mail.example.com -> example.com).
  const domain = config?.domain ?? window.location.hostname.replace(/^(mail|inbox|temp|www)\./, "");
  const ttlHours = config?.ttlHours ?? DEFAULT_TTL_HOURS;
  const address = `${local}@${domain}`;

  useEffect(() => {
    api.config().then(setConfig).catch(() => setLive("offline"));
  }, []);

  // Keep URL and recent addresses in sync with the active address.
  useEffect(() => {
    const path = `/inbox/${local}`;
    if (window.location.pathname !== path) window.history.replaceState(null, "", path);
    try {
      sessionStorage.setItem(SESSION_KEY, local);
    } catch {
      /* storage unavailable */
    }
    setHistory((prev) => {
      const next = [local, ...prev.filter((h) => h !== local)].slice(0, 8);
      saveHistory(next);
      return next;
    });
  }, [local]);

  useEffect(() => {
    const onPop = () => {
      const fromPath = localFromPath();
      if (fromPath) setLocal(fromPath);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const fetchInbox = useCallback(
    async (manual = false) => {
      if (manual) setRefreshing(true);
      try {
        const res = await api.inbox(local);
        const ids = new Set(res.emails.map((e) => e.id));
        if (knownIds.current) {
          const arrived = res.emails.filter((e) => !knownIds.current!.has(e.id));
          if (arrived.length === 1) toast(`New mail from ${arrived[0].fromName || arrived[0].from}`);
          else if (arrived.length > 1) toast(`${arrived.length} new messages`);
          if (arrived.length) {
            setFresh(new Set(arrived.map((e) => e.id)));
            // Waiting on a code? Open the newest message automatically on wide screens.
            if (isWide()) setSelectedId((cur) => cur ?? arrived[0].id);
          }
        }
        knownIds.current = ids;
        setEmails(res.emails);
      } catch {
        setLive("offline");
      } finally {
        setLoadingList(false);
        if (manual) window.setTimeout(() => setRefreshing(false), 400);
      }
    },
    [local],
  );

  // Reset, connect and poll when the address changes.
  useEffect(() => {
    knownIds.current = null;
    setEmails([]);
    setFresh(new Set());
    setSelectedId(null);
    setDetail(null);
    setLoadingList(true);
    setLive("connecting");
    fetchInbox();

    // New mail is pushed over a WebSocket. If it drops, reconnect with
    // backoff and poll in the meantime (4s visible, ~16s in a background tab).
    let socket: WebSocket | null = null;
    let isLive = false;
    let stopped = false;
    let retry = 0;
    let reconnectTimer: number | undefined;
    let pingTimer: number | undefined;
    let ticks = 0;
    let lastFetch = Date.now();

    const refresh = () => {
      lastFetch = Date.now();
      fetchInbox();
    };

    const connect = () => {
      if (stopped) return;
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${proto}//${window.location.host}/api/live/${encodeURIComponent(local)}`);
      socket = ws;
      ws.onopen = () => {
        const wasDown = retry > 0;
        isLive = true;
        retry = 0;
        setLive("live");
        if (wasDown) refresh(); // catch anything that arrived while disconnected
        pingTimer = window.setInterval(() => ws.readyState === WebSocket.OPEN && ws.send("ping"), 30_000);
      };
      ws.onmessage = (event) => {
        if (event.data !== "pong") refresh();
      };
      ws.onclose = () => {
        isLive = false;
        window.clearInterval(pingTimer);
        if (stopped) return;
        setLive("offline");
        retry += 1;
        reconnectTimer = window.setTimeout(connect, Math.min(30_000, 1000 * 2 ** Math.min(retry - 1, 5)));
      };
    };
    connect();

    const tick = () => {
      ticks += 1;
      if (isLive) {
        if (Date.now() - lastFetch >= LIVE_SAFETY_MS) refresh();
      } else if (document.visibilityState === "visible" || ticks % 4 === 0) {
        refresh();
      }
    };
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (!isLive) refresh();
      if (socket?.readyState === WebSocket.CLOSED) {
        window.clearTimeout(reconnectTimer);
        connect();
      }
    };
    const interval = window.setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearInterval(interval);
      window.clearInterval(pingTimer);
      window.clearTimeout(reconnectTimer);
      socket?.close();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [fetchInbox, local]);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  // Load the selected message.
  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setLoadingDetail(true);
    setDetail((d) => (d?.id === selectedId ? d : null));
    api
      .email(selectedId)
      .then((d) => {
        if (cancelled) return;
        setDetail(d);
        if (!d.read) {
          api.markRead(d.id).catch(() => {});
          setEmails((list) => list.map((e) => (e.id === d.id ? { ...e, read: true } : e)));
        }
      })
      .catch(() => {
        if (!cancelled) {
          toast("That message is gone");
          setSelectedId(null);
        }
      })
      .finally(() => !cancelled && setLoadingDetail(false));
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const unread = useMemo(() => emails.filter((e) => !e.read).length, [emails]);
  useEffect(() => {
    document.title = unread ? `(${unread}) ${address}` : `${address} · tmpmail`;
  }, [unread, address]);

  const randomize = useCallback(() => {
    setLocal(randomLocalPart());
    toast("New address ready");
  }, []);

  const deleteEmail = useCallback(
    async (id: string) => {
      const index = emails.findIndex((e) => e.id === id);
      const nextEmail = emails[index + 1] ?? emails[index - 1] ?? null;
      setEmails((list) => list.filter((e) => e.id !== id));
      knownIds.current?.delete(id);
      setSelectedId(isWide() ? (nextEmail?.id ?? null) : null);
      try {
        await api.deleteEmail(id);
        toast("Message deleted");
      } catch {
        toast.error("Couldn't delete that message");
        fetchInbox();
      }
    },
    [emails, fetchInbox],
  );

  const clearInbox = useCallback(async () => {
    setConfirmClear(false);
    setEmails([]);
    setSelectedId(null);
    try {
      await api.clearInbox(local);
      toast("Inbox cleared");
    } catch {
      toast.error("Couldn't clear the inbox");
      fetchInbox();
    }
  }, [fetchInbox, local]);

  // Keyboard shortcuts. Deliberately instant: nothing here animates.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;
      if (e.key === "?") {
        setInfoOpen(true);
        return;
      }
      const index = emails.findIndex((m) => m.id === selectedId);
      const move = (delta: number) => {
        const next = emails[Math.min(emails.length - 1, Math.max(0, index + delta))];
        if (next) {
          setSelectedId(next.id);
          listRef.current?.querySelector(`[data-id="${next.id}"]`)?.scrollIntoView({ block: "nearest" });
        }
      };
      switch (e.key) {
        case "j":
        case "ArrowDown":
          e.preventDefault();
          move(index < 0 ? 0 : 1);
          break;
        case "k":
        case "ArrowUp":
          e.preventDefault();
          move(index < 0 ? 0 : -1);
          break;
        case "c":
          copyText(address).then((ok) => ok && toast("Address copied"));
          break;
        case "n":
          randomize();
          break;
        case "r":
          fetchInbox(true);
          break;
        case "Delete":
        case "Backspace":
        case "#":
          if (selectedId) deleteEmail(selectedId);
          break;
        case "Escape":
          setSelectedId(null);
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [address, deleteEmail, emails, fetchInbox, randomize, selectedId]);

  const readerOpen = selectedId !== null;
  const empty = !loadingList && emails.length === 0;

  return (
    <div className="flex h-full flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
      >
        Skip to messages
      </a>

      <header className="flex h-14 shrink-0 items-center justify-between px-4 pt-[env(safe-area-inset-top)] md:px-6">
        <a href="/" className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.02em]" aria-label="tmpmail home">
          <img src="/favicon.svg" alt="" className="size-6" />
          tmpmail
        </a>
        <nav aria-label="Site" className="-mr-2 flex items-center gap-1">
          <Button variant="outline" size="sm" className="mr-1" onClick={() => setAgentOpen(true)}>
            <Bot aria-hidden />
            <span className="sm:hidden">AI agents</span>
            {/* Baseline-aligned so the small caps label sits on the same line as the text, not centered on its own box. */}
            <span className="hidden items-baseline gap-1.5 sm:flex">
              Use with AI agents
              <span className="hidden font-mono text-[11px] text-muted-foreground md:inline">MCP</span>
            </span>
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setInfoOpen(true)} title="About and safety (?)" aria-label="About and safety">
            <Info aria-hidden />
            <span className="hidden sm:inline">About</span>
          </Button>
          <Button variant="ghost" size="sm" asChild>
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" aria-label="Source code on GitHub">
              <GitHubMark />
              <span className="hidden sm:inline">GitHub</span>
            </a>
          </Button>
        </nav>
      </header>

      <div className={cn("border-b", readerOpen && "hidden md:block")}>
        <AddressPanel
          local={local}
          domain={domain}
          ttlHours={ttlHours}
          live={live}
          history={history}
          onChange={setLocal}
          onRandom={randomize}
          onForget={(h) =>
            setHistory((prev) => {
              const next = prev.filter((x) => x !== h);
              saveHistory(next);
              return next;
            })
          }
        />
      </div>

      <main id="main" className="flex min-h-0 flex-1">
        <section
          aria-labelledby="inbox-title"
          className={cn("min-h-0 w-full flex-col md:flex md:w-[360px] md:shrink-0 md:border-r lg:w-[400px]", readerOpen ? "hidden" : "flex")}
        >
          <div className="flex h-12 shrink-0 items-center gap-2 pr-2 pl-4 md:pr-4 md:pl-6">
            <h2 id="inbox-title" className="font-semibold">
              Inbox
            </h2>
            {emails.length > 0 && <span className="tabular text-[13px] text-muted-foreground">{emails.length}</span>}
            <div className="ml-auto flex items-center">
              <IconButton label="Refresh" shortcut="R" onClick={() => fetchInbox(true)}>
                <RefreshCw aria-hidden className={cn(refreshing && "animate-spin")} />
              </IconButton>
              <IconButton
                label="Delete all messages"
                className="hover:text-destructive"
                disabled={!emails.length}
                onClick={() => setConfirmClear(true)}
              >
                <Trash2 aria-hidden />
              </IconButton>
            </div>
          </div>
          <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4">
            {empty ? (
              <WaitingForMail address={address} compact />
            ) : (
              <MessageList emails={emails} loading={loadingList} selectedId={selectedId} fresh={fresh} now={now} onSelect={setSelectedId} />
            )}
          </div>
        </section>

        <section aria-label="Message" className={cn("min-h-0 min-w-0 flex-1 overflow-y-auto", readerOpen ? "block" : "hidden md:block")}>
          {readerOpen ? (
            <Reader email={detail} loading={loadingDetail} now={now} onBack={() => setSelectedId(null)} onDelete={deleteEmail} />
          ) : (
            <div className="flex h-full items-center justify-center p-8">
              {empty ? <WaitingForMail address={address} onAgents={() => setAgentOpen(true)} /> : <SelectHint />}
            </div>
          )}
        </section>
      </main>

      <AgentDialog open={agentOpen} onOpenChange={setAgentOpen} domain={domain} ttlHours={ttlHours} />

      <InfoDialog
        open={infoOpen}
        domain={domain}
        ttlHours={ttlHours}
        onClose={() => {
          setInfoOpen(false);
          markIntroSeen();
        }}
      />

      <Dialog open={confirmClear} onOpenChange={setConfirmClear}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete all {emails.length} messages?</DialogTitle>
            <DialogDescription>
              Everything in <span className="font-mono text-foreground">{address}</span> is removed for good. This can't be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmClear(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={clearInbox}>
              Delete all
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function WaitingForMail({ address, compact = false, onAgents }: { address: string; compact?: boolean; onAgents?: () => void }) {
  if (compact) {
    return (
      <div className="px-4 py-8 md:px-6">
        <p className="font-medium">No mail yet</p>
        <p className="mt-1 max-w-72 text-[13px] text-muted-foreground">
          Use the address above anywhere. Messages appear here the moment they arrive.
        </p>
      </div>
    );
  }

  return (
    <div className="animate-fade-up w-full max-w-sm">
      <h2 className="text-lg font-semibold tracking-[-0.01em]">Waiting for mail</h2>
      <p className="mt-1.5 text-muted-foreground">
        Sign up somewhere with this address. The email opens here as soon as it lands, with any code or sign-in link ready to use.
      </p>
      <CopyButton value={address} message="Address copied" variant="outline" className="mt-5">
        Copy address
      </CopyButton>
      {onAgents && (
        <p className="mt-6 text-[13px] text-muted-foreground">
          Building something?{" "}
          <button className="font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground" onClick={onAgents}>
            Let your AI agent use tmpmail over MCP
          </button>
        </p>
      )}
      <KbdGroup className="mt-8 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <Kbd>C</Kbd>
        <span className="mr-3 font-sans">copy</span>
        <Kbd>N</Kbd>
        <span className="mr-3 font-sans">new address</span>
        <Kbd>?</Kbd>
        <span className="font-sans">help</span>
      </KbdGroup>
    </div>
  );
}

function SelectHint() {
  return (
    <div className="text-center text-muted-foreground">
      <p>Select a message to read it</p>
      <KbdGroup className="mt-3 hidden items-center justify-center gap-1.5 text-xs md:flex">
        <Kbd>J</Kbd>
        <Kbd>K</Kbd>
        <span className="font-sans">to move</span>
      </KbdGroup>
    </div>
  );
}
