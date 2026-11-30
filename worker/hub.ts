import { DurableObject } from "cloudflare:workers";

const MAX_SOCKETS = 50;

/**
 * One instance per inbox address. Browsers viewing that inbox hold a
 * WebSocket here; when mail arrives the email handler calls notify() and
 * every open tab is told to refresh. Uses the hibernation API, so idle
 * sockets cost nothing and keep-alive pings are answered without waking.
 */
export class InboxHub extends DurableObject<Record<string, never>> {
  constructor(ctx: DurableObjectState, env: Record<string, never>) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected a WebSocket", { status: 426 });
    }
    if (this.ctx.getWebSockets().length >= MAX_SOCKETS) {
      return new Response("Too many viewers for this inbox", { status: 429 });
    }
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Tell every viewer the inbox changed. */
  notify(event: { type: "new" | "changed"; id?: string }) {
    const data = JSON.stringify(event);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(data);
      } catch {
        // socket already closing
      }
    }
  }

  // Clients never need to send anything but pings (auto-answered above).
  async webSocketMessage() {}

  async webSocketClose(ws: WebSocket, code: number) {
    try {
      ws.close(code === 1005 ? 1000 : code, "bye");
    } catch {
      // already closed
    }
  }
}
