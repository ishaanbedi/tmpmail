import { useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight, Download, ImageOff, Paperclip, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatBytes, fullDate, timeLeft, type EmailDetail } from "@/lib";
import { CopyButton, IconButton } from "./actions";
import { EmailFrame, hasRemoteContent } from "./EmailFrame";

type View = "html" | "text" | "headers";

type Props = {
  email: EmailDetail | null;
  loading: boolean;
  now: number;
  onBack: () => void;
  onDelete: (id: string) => void;
};

export function Reader({ email, loading, now, onBack, onDelete }: Props) {
  const [view, setView] = useState<View>("html");
  const [allowRemote, setAllowRemote] = useState(false);

  useEffect(() => {
    setView(email?.html ? "html" : "text");
    setAllowRemote(false);
  }, [email?.id, email?.html]);

  if (loading && !email) {
    return (
      <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6 md:px-8" aria-busy>
        <Skeleton className="h-7 w-2/3" />
        <div className="space-y-2">
          <Skeleton className="h-3.5 w-48" />
          <Skeleton className="h-3 w-64" />
        </div>
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    );
  }

  if (!email) return null;

  const attachments = email.attachments.filter((a) => !a.inline);
  const remote = view === "html" && hasRemoteContent(email.html);
  const primaryLinks = email.links.slice(0, email.code ? 1 : 2);

  return (
    <article className="@container mx-auto w-full max-w-3xl px-4 pt-3 pb-16 md:px-8 md:pt-6" aria-labelledby="email-subject">
      <Button variant="ghost" className="-ml-3 mb-2 md:hidden" onClick={onBack}>
        <ArrowLeft aria-hidden />
        Inbox
      </Button>

      <header className="flex items-start gap-3">
        <h2 id="email-subject" className="min-w-0 flex-1 text-xl leading-snug font-semibold tracking-[-0.02em] text-balance @lg:text-2xl">
          {email.subject || "(no subject)"}
        </h2>
        <div className="-mr-1.5 flex shrink-0 items-center">
          <IconButton label="Download original (.eml)" asChild>
            <a href={`/api/email/${email.id}/raw`} download>
              <Download aria-hidden />
            </a>
          </IconButton>
          <IconButton label="Delete message" shortcut="Del" className="hover:text-destructive" onClick={() => onDelete(email.id)}>
            <Trash2 aria-hidden />
          </IconButton>
        </div>
      </header>

      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-[13px]">
        <p className="min-w-0">
          <span className="text-sm font-medium">{email.fromName || email.from}</span>
          {email.fromName && <span className="ml-1.5 text-muted-foreground">{email.from}</span>}
        </p>
        <p className="tabular shrink-0 text-muted-foreground">
          {fullDate(email.receivedAt)}
          <span className="text-subtle-foreground"> · {timeLeft(email.expiresAt, now)}</span>
        </p>
      </div>

      {(email.code || primaryLinks.length > 0) && (
        <section
          aria-label="Quick actions"
          className="mt-6 flex flex-col gap-4 rounded-xl bg-muted p-4 @lg:flex-row @lg:items-center @lg:p-5"
        >
          {email.code && (
            <div className="flex min-w-0 flex-1 items-center gap-4">
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">Verification code</p>
                <p className="mt-0.5 font-mono text-[28px] leading-none font-semibold tracking-[0.14em] tabular select-all">{email.code}</p>
              </div>
              <CopyButton value={email.code} message={`Copied ${email.code}`} className="ml-auto">
                Copy code
              </CopyButton>
            </div>
          )}
          {primaryLinks.length > 0 && (
            <div className="flex flex-wrap gap-2 @lg:ml-auto">
              {primaryLinks.map((link) => (
                <Button key={link.url} variant={email.code ? "outline" : "default"} className="max-w-full" asChild>
                  <a href={link.url} target="_blank" rel="noopener noreferrer" title={link.url}>
                    <span className="truncate">{linkLabel(link.label)}</span>
                    <ArrowUpRight aria-hidden />
                  </a>
                </Button>
              ))}
            </div>
          )}
        </section>
      )}

      {attachments.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2" aria-label="Attachments">
          {attachments.map((a) => (
            <li key={a.idx}>
              <Button variant="outline" size="sm" className="max-w-72 font-normal" asChild>
                <a href={`/api/email/${email.id}/attachments/${a.idx}`} download={a.filename}>
                  <Paperclip className="text-muted-foreground" aria-hidden />
                  <span className="truncate">{a.filename}</span>
                  <span className="tabular text-muted-foreground">{formatBytes(a.size)}</span>
                </a>
              </Button>
            </li>
          ))}
        </ul>
      )}

      <Tabs value={view} onValueChange={(v) => setView(v as View)} className="mt-6 gap-3">
        <div className="flex items-center gap-3">
          <TabsList>
            {email.html && <TabsTrigger value="html">HTML</TabsTrigger>}
            <TabsTrigger value="text">Text</TabsTrigger>
            <TabsTrigger value="headers">Headers</TabsTrigger>
          </TabsList>
          {remote && !allowRemote && (
            <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setAllowRemote(true)}>
              <ImageOff aria-hidden />
              Show images
            </Button>
          )}
        </div>

        {email.html && (
          <TabsContent value="html">
            <EmailFrame html={email.html} allowRemote={allowRemote} />
          </TabsContent>
        )}
        <TabsContent value="text">
          <div className="rounded-xl border px-5 py-4">
            {email.text.trim() ? (
              <pre className="font-sans text-sm leading-relaxed break-words whitespace-pre-wrap">{linkify(email.text)}</pre>
            ) : (
              <p className="text-muted-foreground">This message has no plain-text version.</p>
            )}
          </div>
        </TabsContent>
        <TabsContent value="headers">
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-left font-mono text-xs">
              <caption className="sr-only">Message headers</caption>
              <tbody className="divide-y">
                {email.headers.map((h, i) => (
                  <tr key={i} className="align-baseline">
                    <th scope="row" className="w-40 py-2 pr-3 pl-4 font-medium whitespace-nowrap text-muted-foreground">
                      {h.key}
                    </th>
                    <td className="py-2 pr-4 break-all">{h.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>
      </Tabs>
    </article>
  );
}

function linkLabel(label: string) {
  const clean = label.trim();
  if (!clean || clean.length > 40 || /^https?:/i.test(clean)) return "Open link";
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

function linkify(text: string) {
  const parts = text.split(/(https?:\/\/[^\s<>()"']+)/g);
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="text-link underline decoration-link/30 underline-offset-2 hover:decoration-link">
        {part}
      </a>
    ) : (
      part
    ),
  );
}
