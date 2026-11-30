# Host your own tmpmail

About 10 minutes. Everything fits in Cloudflare's free plan.

> tmpmail is a testing tool. If you open your copy to other people, make sure they know their inboxes are public and wiped after 1 hour. The [SECURITY.md](../SECURITY.md) wording is a good starting point.

**You need:**

- A Cloudflare account.
- A domain on Cloudflare that you **don't** use for real email. tmpmail takes over all of its mail. A cheap `.lol` or `.xyz` from Cloudflare Registrar works well.
- Node.js 22.18+.

## 1. Set up

```bash
git clone https://github.com/ishaanbedi/tmpmail.git
cd tmpmail
npm install
npx wrangler login
npx wrangler d1 create tmpmail          # copy the database_id it prints
npx wrangler r2 bucket create tmpmail-raw
cp wrangler.jsonc wrangler.local.jsonc  # your private config, git-ignored
```

## 2. Edit `wrangler.local.jsonc`

Change three values:

```jsonc
"database_id": "<id from step 1>",
"DOMAINS": "example.com",                                    // your domain
"routes": [{ "pattern": "example.com", "custom_domain": true }]  // where the site lives
```

The site can live on the bare domain or a subdomain like `mail.example.com`.

## 3. Deploy

```bash
npm run db:migrate:remote
npm run deploy
```

Open `https://example.com/api/health`. It should say `{"ok":true}`. The certificate can take a minute.

## 4. Turn on email

In the Cloudflare dashboard, open your domain, then go to **Email → Email Routing**:

1. Click **Enable Email Routing** and accept the DNS records it adds.
2. Under **Routing rules → Catch-all address**, click **Edit**, choose **Send to a Worker → tmpmail**, then save and make sure it's on.

Do this step in the dashboard. Wrangler can't point the catch-all at a Worker.

## 5. Test it

From Gmail, send an email to `hello@example.com`, then open `https://example.com/inbox/hello`. It should show up within seconds.

> Sending straight from your own computer with SMTP gets rejected by Cloudflare. That's normal and doesn't mean your setup is broken.

## Update

```bash
git pull && npm install && npm run db:migrate:remote && npm run deploy
```

## Something's wrong?

| Problem | Fix |
| --- | --- |
| Mail never arrives | Run `npx wrangler email routing rules get example.com catch-all`. It must say `Enabled: true` and `worker: tmpmail`. If not, redo step 4. |
| Email Routing won't verify | Check the nameservers are Cloudflare's (`dig NS example.com`) and that old MX records are gone. |
| Local site errors with `no such table` | Run `npm run db:migrate:local`. |
| A code wasn't detected | Add the email as a case in `test/extract.test.ts` and tune `worker/lib.ts`. |

## More options

- **Several domains on one site:** set `"DOMAINS": "a.com,b.com"` and add a route for each. Each site hands out addresses on its own domain. Turn on email (step 4) for every domain.
- **Separate deployments:** make another config such as `wrangler.local.other.jsonc`, with its own `name`, database and bucket, then run `CONFIG=wrangler.local.other.jsonc npm run deploy`.
- **Message lifetime and size:** change `TTL_HOURS` (default 1, decimals like `0.5` work) and `MAX_EMAIL_MB` in your config.

## Remove it

```bash
./scripts/wrangler.sh delete
npx wrangler d1 delete tmpmail
npx wrangler r2 bucket delete tmpmail-raw   # empty it first
```

Then turn off Email Routing for the domain in the dashboard.
