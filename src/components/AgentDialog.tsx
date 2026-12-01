import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatHours } from "../../shared/duration";
import { CopyButton } from "./actions";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  domain: string;
  ttlHours: number;
};

const TOOLS: [string, string][] = [
  ["create_inbox", "Gets a fresh, hard-to-guess address"],
  ["wait_for_email", "Waits for new mail and returns the code and links"],
  ["read_email", "Reads one message as plain text"],
  ["list_emails", "Lists an inbox, newest first"],
  ["delete_inbox", "Cleans up when the agent is done"],
];

/** A prompt any agent can follow to add the server to its own MCP config. */
export function installPrompt(url: string) {
  return [
    `Install the tmpmail MCP server for me. It's a remote MCP server at ${url} using the Streamable HTTP transport, with no authentication. Name it "tmpmail".`,
    `If you're Claude Code, run: claude mcp add --transport http tmpmail ${url}`,
    `Otherwise, add it to this app's MCP configuration (for example ~/.cursor/mcp.json for Cursor or .vscode/mcp.json for VS Code).`,
    `Then confirm it works by listing its tools (you should see create_inbox and wait_for_email), and tell me if I need to restart anything.`,
  ].join("\n\n");
}

/** How to connect an MCP client, with copy-ready setup for the common ones. */
export function AgentDialog({ open, onOpenChange, domain, ttlHours }: Props) {
  const url = `${window.location.origin}/mcp`;
  const prompt = installPrompt(url);
  const clients = [
    {
      id: "claude-code",
      label: "Claude Code",
      where: "Run in your terminal:",
      code: `claude mcp add --transport http tmpmail ${url}`,
    },
    {
      id: "cursor",
      label: "Cursor",
      where: "Add to ~/.cursor/mcp.json:",
      code: JSON.stringify({ mcpServers: { tmpmail: { url } } }, null, 2),
    },
    {
      id: "vscode",
      label: "VS Code",
      where: "Add to .vscode/mcp.json:",
      code: JSON.stringify({ servers: { tmpmail: { type: "http", url } } }, null, 2),
    },
    {
      id: "claude",
      label: "Claude apps",
      where: "In Claude, open Settings, then Connectors, choose Add custom connector and paste:",
      code: url,
    },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(760px,calc(100dvh-32px))] flex-col gap-0 p-0 sm:max-w-[560px]">
        <DialogHeader className="px-6 pt-6 pb-5">
          <DialogTitle className="text-lg tracking-[-0.02em]">Let your AI agent check its own email</DialogTitle>
          <DialogDescription>
            Connect tmpmail to any MCP client. Your agent can make an inbox, sign up for something, wait for the verification email
            and use the code, without you copying anything.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 space-y-6 overflow-y-auto px-6 pb-6">
          <section aria-labelledby="mcp-prompt">
            <div className="flex items-center justify-between gap-3">
              <h3 id="mcp-prompt" className="text-sm font-semibold">
                Fastest: let your agent install it
              </h3>
              <CopyButton value={prompt} message="Prompt copied. Paste it to your agent." size="sm" className="shrink-0">
                Copy prompt
              </CopyButton>
            </div>
            <p className="mt-1 text-[13px] text-muted-foreground">Paste this into Claude Code, Cursor or any agent that can edit its own settings.</p>
            <p className="mt-2 max-h-40 overflow-y-auto rounded-lg bg-muted px-4 py-3 text-[13px] leading-relaxed whitespace-pre-wrap">{prompt}</p>
          </section>

          <section aria-labelledby="mcp-url">
            <h3 id="mcp-url" className="text-sm font-semibold">
              Server URL
            </h3>
            <div className="mt-2 flex items-center gap-2 rounded-lg border py-1 pr-1 pl-3">
              <code className="min-w-0 flex-1 truncate font-mono text-[13px]">{url}</code>
              <CopyButton value={url} message="MCP URL copied" variant="ghost" size="sm" className="shrink-0">
                Copy
              </CopyButton>
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">Streamable HTTP. No sign-up or API key.</p>
          </section>

          <section aria-labelledby="mcp-setup">
            <h3 id="mcp-setup" className="text-sm font-semibold">
              Or set it up yourself
            </h3>
            <Tabs defaultValue="claude-code" className="mt-2 gap-3">
              <TabsList className="w-full sm:w-fit">
                {clients.map((c) => (
                  <TabsTrigger key={c.id} value={c.id} className="text-[13px]">
                    {c.label}
                  </TabsTrigger>
                ))}
              </TabsList>
              {clients.map((c) => (
                <TabsContent key={c.id} value={c.id}>
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-[13px] text-muted-foreground">{c.where}</p>
                    <CopyButton value={c.code} message="Copied" variant="ghost" size="sm" className="-mr-2 shrink-0">
                      Copy
                    </CopyButton>
                  </div>
                  <pre className="mt-1.5 overflow-x-auto rounded-lg bg-muted px-4 py-3 font-mono text-[12.5px] leading-relaxed">{c.code}</pre>
                </TabsContent>
              ))}
            </Tabs>
          </section>

          <section aria-labelledby="mcp-try">
            <h3 id="mcp-try" className="text-sm font-semibold">
              Then ask something like
            </h3>
            <blockquote className="mt-2 border-l-2 pl-3 text-[13px] text-muted-foreground">
              Make a tmpmail inbox, sign up for a test account at my staging site with it, then wait for the verification email and
              enter the code.
            </blockquote>
          </section>

          <section aria-labelledby="mcp-tools">
            <h3 id="mcp-tools" className="text-sm font-semibold">
              What it can do
            </h3>
            <dl className="mt-2 divide-y text-[13px]">
              {TOOLS.map(([name, what]) => (
                <div key={name} className="flex items-baseline gap-4 py-2">
                  <dt className="w-32 shrink-0 font-mono text-[12.5px]">{name}</dt>
                  <dd className="text-muted-foreground">{what}</dd>
                </div>
              ))}
            </dl>
          </section>

          <p className="rounded-lg bg-warning-surface px-3 py-2.5 text-[13px]">
            Agent inboxes on {domain} are public and deleted after {formatHours(ttlHours)}, just like yours. Use them for test accounts only.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
