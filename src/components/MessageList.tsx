import { Paperclip } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { relativeTime, type EmailMeta } from "@/lib";
import { cn } from "@/lib/utils";
import { CopyButton } from "./actions";

type Props = {
  emails: EmailMeta[];
  loading: boolean;
  selectedId: string | null;
  fresh: Set<string>;
  now: number;
  onSelect: (id: string) => void;
};

export function MessageList({ emails, loading, selectedId, fresh, now, onSelect }: Props) {
  if (loading) {
    return (
      <ul aria-busy className="px-1 py-1 md:px-3">
        {[0, 1, 2].map((i) => (
          <li key={i} className="space-y-2 px-3 py-3.5">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-3.5 w-52" />
            <Skeleton className="h-3 w-40" />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <ul role="listbox" aria-label="Messages" className="space-y-px px-1 py-1 md:px-3">
      {emails.map((email) => (
        <MessageRow
          key={email.id}
          email={email}
          selected={email.id === selectedId}
          fresh={fresh.has(email.id)}
          now={now}
          onSelect={onSelect}
        />
      ))}
    </ul>
  );
}

function MessageRow({
  email,
  selected,
  fresh,
  now,
  onSelect,
}: {
  email: EmailMeta;
  selected: boolean;
  fresh: boolean;
  now: number;
  onSelect: (id: string) => void;
}) {
  const sender = email.fromName || email.from;
  const unread = !email.read;

  return (
    <li
      role="option"
      aria-selected={selected}
      data-id={email.id}
      className={cn(
        "group relative rounded-lg transition-colors duration-150",
        selected ? "bg-accent" : "hover:bg-muted",
        fresh && "animate-mail-in",
      )}
    >
      <button
        onClick={() => onSelect(email.id)}
        className="block w-full rounded-lg px-3 py-3 text-left outline-offset-[-2px]"
      >
        <div className="flex items-baseline gap-2">
          {unread && <span className="size-1.5 shrink-0 self-center rounded-full bg-link" aria-label="Unread" />}
          <span className={cn("min-w-0 flex-1 truncate", unread ? "font-semibold" : "text-muted-foreground")}>{sender}</span>
          <time className="tabular shrink-0 text-xs text-subtle-foreground" dateTime={new Date(email.receivedAt).toISOString()}>
            {relativeTime(email.receivedAt, now)}
          </time>
        </div>
        <p className={cn("mt-0.5 truncate", unread ? "font-medium" : "text-foreground/80")}>{email.subject || "(no subject)"}</p>
        <div className="mt-0.5 flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">{email.preview || "No preview"}</p>
          {email.attachments > 0 && (
            <Paperclip className="size-3.5 shrink-0 text-subtle-foreground" aria-label={`${email.attachments} attachments`} />
          )}
        </div>
      </button>

      {email.code && (
        <div className="-mt-1 flex items-center gap-2 px-3 pb-3">
          <span className="font-mono text-[15px] font-medium tracking-[0.08em] tabular">{email.code}</span>
          <CopyButton
            value={email.code}
            message={`Copied ${email.code}`}
            variant="ghost"
            size="xs"
            className="text-muted-foreground"
            aria-label={`Copy code ${email.code}`}
          >
            Copy
          </CopyButton>
        </div>
      )}
    </li>
  );
}
