# tmpmail

Disposable email on your own domain. Any address works instantly, mail deletes itself after 1 hour, and it all runs on one Cloudflare Worker.

**Try it:** [tmpmail.lol](https://tmpmail.lol)

![tmpmail inbox](docs/screenshots/inbox-dark.png)

- Codes and verify links show up as one-click buttons.
- New mail appears instantly, no refresh.
- Trackers and remote images are blocked until you allow them.
- AI agents can use it too, over MCP.

> [!WARNING]
> **tmpmail is a testing tool, not a personal inbox.** Every inbox is public, and all mail is deleted after 1 hour with no way to get it back. Don't use it for personal email or for sign-ups that matter (banking, work, anything you'll need to log in to again). You use tmpmail entirely at your own risk; see [SECURITY.md](SECURITY.md).

## Use it from AI agents

Add the MCP server (no key needed):

```bash
claude mcp add --transport http tmpmail https://tmpmail.lol/mcp
```

Other clients take the same URL: `{ "type": "http", "url": "https://tmpmail.lol/mcp" }`.

Ask your agent to sign up somewhere with a tmpmail address. It uses `create_inbox` to get an address, `wait_for_email` to get the code or link, and `delete_inbox` to clean up afterwards.

## Host your own

You need a free Cloudflare account and a spare domain on Cloudflare. Follow [docs/self-hosting.md](docs/self-hosting.md); it takes about 10 minutes.

## Develop

```bash
npm install
npm run db:migrate:local
npm run dev           # http://localhost:5173
npm run send-sample   # drop sample emails into the local inbox
npm test
```

[MIT license](LICENSE)
