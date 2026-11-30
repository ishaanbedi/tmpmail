import { useEffect, useState } from "react";
import { History, MoreHorizontal, PenLine, Shuffle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { isValidLocalPart, sanitizeLocalPart } from "@/lib";
import { formatHours } from "../../shared/duration";
import { CopyButton } from "./actions";

export type LiveState = "connecting" | "live" | "offline";

type Props = {
  local: string;
  domain: string;
  ttlHours: number;
  live: LiveState;
  history: string[];
  onChange: (local: string) => void;
  onRandom: () => void;
  onForget: (local: string) => void;
};

/** The page's focal object: the address, how to copy it, and whether mail is flowing. */
export function AddressPanel({ local, domain, ttlHours, live, history, onChange, onRandom, onForget }: Props) {
  const [customOpen, setCustomOpen] = useState(false);
  const address = `${local}@${domain}`;
  const recent = history.filter((h) => h !== local);

  return (
    <section aria-labelledby="address-label" className="px-4 pt-5 pb-5 md:px-6 md:pt-7 md:pb-6">
      <p id="address-label" className="text-[13px] text-muted-foreground">
        Your temporary address
      </p>

      <div className="mt-1.5 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <p
          className="min-w-0 font-mono text-[22px] leading-tight font-medium tracking-[-0.02em] [overflow-wrap:anywhere] sm:text-[28px]"
          aria-label={address}
        >
          {local}
          <wbr />
          <span className="text-subtle-foreground">@{domain}</span>
        </p>

        <div className="flex shrink-0 items-center gap-2">
          <CopyButton value={address} message="Address copied" className="flex-1 sm:flex-none">
            Copy address
          </CopyButton>
          <Button variant="outline" onClick={onRandom} aria-label="New random address" title="New random address (N)">
            <Shuffle aria-hidden />
            <span className="hidden sm:inline">New address</span>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label="More address options">
                <MoreHorizontal aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={6} className="w-72">
              <DropdownMenuGroup>
                <DropdownMenuItem onSelect={() => setCustomOpen(true)}>
                  <PenLine aria-hidden />
                  Choose an address
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={onRandom}>
                  <Shuffle aria-hidden />
                  Random address
                  <DropdownMenuShortcut>N</DropdownMenuShortcut>
                </DropdownMenuItem>
              </DropdownMenuGroup>
              {recent.length > 0 && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="flex items-center gap-1.5 text-xs font-normal text-muted-foreground">
                    <History className="size-3" aria-hidden />
                    Recent on this device
                  </DropdownMenuLabel>
                  {recent.map((h) => (
                    <DropdownMenuItem key={h} onSelect={() => onChange(h)} className="group pr-1 font-mono text-[13px]">
                      <span className="min-w-0 flex-1 truncate">{h}</span>
                      <button
                        type="button"
                        className="flex size-6 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus:opacity-100 hover:text-foreground"
                        aria-label={`Forget ${h}`}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onForget(h);
                        }}
                      >
                        <X className="size-3.5" />
                      </button>
                    </DropdownMenuItem>
                  ))}
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <p className="mt-3 flex items-center gap-2 text-[13px] text-muted-foreground" aria-live="polite">
        <LiveDot state={live} />
        <span>
          {live === "live" ? "Listening for mail" : live === "connecting" ? "Connecting" : "Reconnecting, checking every few seconds"}
          <span className="text-subtle-foreground"> · deleted after {formatHours(ttlHours)}</span>
        </span>
      </p>

      <CustomAddressDialog
        open={customOpen}
        onOpenChange={setCustomOpen}
        current={local}
        domain={domain}
        onSubmit={(next) => {
          onChange(next);
          setCustomOpen(false);
        }}
      />
    </section>
  );
}

/** A static dot: green when pushes are live. Color plus the text beside it, never color alone. */
function LiveDot({ state }: { state: LiveState }) {
  const color = state === "live" ? "bg-success" : state === "offline" ? "bg-warning" : "bg-subtle-foreground";
  return <span className={`size-1.5 shrink-0 rounded-full transition-colors duration-300 ${color}`} aria-hidden />;
}

function CustomAddressDialog({
  open,
  onOpenChange,
  current,
  domain,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  current: string;
  domain: string;
  onSubmit: (local: string) => void;
}) {
  const [draft, setDraft] = useState(current);
  const valid = isValidLocalPart(draft);

  useEffect(() => {
    if (open) setDraft(current);
  }, [open, current]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form
          className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) onSubmit(draft);
          }}
        >
          <DialogHeader>
            <DialogTitle>Choose an address</DialogTitle>
            <DialogDescription>
              Any name works instantly. Short names are easy for others to guess, so pick something unusual.
            </DialogDescription>
          </DialogHeader>
          <label className="flex h-10 items-center rounded-lg border border-input px-3 font-mono text-sm transition-[border-color,box-shadow] duration-150 focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/20">
            <span className="sr-only">Name before the @</span>
            <input
              autoFocus
              value={draft}
              onChange={(e) => setDraft(sanitizeLocalPart(e.target.value))}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              inputMode="email"
              placeholder="your-name"
              aria-invalid={!valid}
              className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-subtle-foreground"
            />
            <span className="shrink-0 text-subtle-foreground">@{domain}</span>
          </label>
          <p className="-mt-2 text-xs text-muted-foreground">Letters, numbers, dots, dashes, underscores and plus signs.</p>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!valid}>
              Use this address
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
