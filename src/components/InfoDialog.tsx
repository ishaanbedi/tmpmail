import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { formatHours } from "../../shared/duration";

type Props = {
  open: boolean;
  domain: string;
  ttlHours: number;
  onClose: () => void;
};

const SEEN_KEY = "tmpmail:intro-seen";
// Bump when the notice changes in a way returning visitors should see again.
const SEEN_VERSION = "3";

export function hasSeenIntro(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === SEEN_VERSION;
  } catch {
    return true; // storage blocked: don't nag on every visit
  }
}

export function markIntroSeen() {
  try {
    localStorage.setItem(SEEN_KEY, SEEN_VERSION);
  } catch {
    /* storage unavailable */
  }
}

export function InfoDialog({ open, domain, ttlHours, onClose }: Props) {
  const ttl = formatHours(ttlHours);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="flex max-h-[min(720px,calc(100dvh-32px))] flex-col gap-0 p-0 sm:max-w-[520px]">
        <DialogHeader className="px-6 pt-6 pb-4">
          <DialogTitle className="text-lg tracking-[-0.02em]">Throwaway inboxes on {domain}</DialogTitle>
          <DialogDescription>
            A tool for testing: check sign-up flows, grab one-time codes, try services you don't trust yet. No sign-up, no password, and
            mail deletes itself after {ttl}.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 space-y-6 overflow-y-auto px-6 pb-6">
          <section aria-labelledby="info-safety" className="rounded-xl bg-warning-surface p-4">
            <h3 id="info-safety" className="flex items-center gap-2 font-medium text-warning">
              <ShieldAlert className="size-4" aria-hidden />
              For testing only, not a personal inbox
            </h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[13px] marker:text-warning">
              <li>Every inbox is public. There are no passwords, so anyone who knows or guesses an address can read or delete its mail.</li>
              <li>All mail is permanently deleted after {ttl}. Nobody can get it back, including whoever runs this site.</li>
              <li>Don't use it for personal email or anything sensitive: banking, work, health, or any account you might need to recover later.</li>
              <li>Simple names like "test" or "john" are easy to guess. Random addresses are much safer.</li>
            </ul>
            <p className="mt-3 text-[13px] font-medium">
              You use this site at your own risk. What you receive here, and any account you sign up for with it, is your responsibility.
            </p>
          </section>

          <section aria-labelledby="info-how">
            <h3 id="info-how" className="text-sm font-semibold">
              How it works
            </h3>
            <dl className="mt-2 space-y-3 text-[13px]">
              <Fact term="Any address works">
                Mail sent to <span className="font-mono">anything@{domain}</span> lands in that inbox. Use the random one or choose your own.
              </Fact>
              <Fact term="Codes are ready to copy">Verification codes and sign-in links are pulled out of each email so you can use them in one click.</Fact>
              <Fact term="Works with AI agents">Connect any MCP client and agents can create inboxes and read codes themselves. See Use with AI agents at the top.</Fact>
              <Fact term="Trackers stay off">Remote images, often used to see when you open an email, stay hidden until you show them. Scripts never run.</Fact>
              <Fact term="Risky files are refused">Emails with executable attachments are rejected. Still, only open attachments you expected.</Fact>
            </dl>
          </section>

          <section aria-labelledby="info-keys" className="hidden md:block">
            <h3 id="info-keys" className="text-sm font-semibold">
              Keyboard shortcuts
            </h3>
            <dl className="mt-2 grid grid-cols-2 gap-x-8 gap-y-2 text-[13px]">
              <Shortcut keys={["J", "K"]} label="Next / previous" />
              <Shortcut keys={["C"]} label="Copy address" />
              <Shortcut keys={["N"]} label="New address" />
              <Shortcut keys={["R"]} label="Refresh" />
              <Shortcut keys={["Del"]} label="Delete message" />
              <Shortcut keys={["?"]} label="Show this guide" />
            </dl>
          </section>
        </div>

        <DialogFooter className="items-center border-t px-6 py-4 sm:justify-between">
          <p className="hidden text-xs text-muted-foreground sm:block">Reopen this from the About button.</p>
          <Button onClick={onClose}>I understand</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Fact({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="font-medium">{term}</dt>
      <dd className="text-muted-foreground">{children}</dd>
    </div>
  );
}

function Shortcut({ keys, label }: { keys: string[]; label: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="flex gap-1">
        {keys.map((k) => (
          <Kbd key={k}>{k}</Kbd>
        ))}
      </dd>
    </div>
  );
}
