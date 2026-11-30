# Security

## Know this first

tmpmail is a **tool for testing**: checking sign-up flows, grabbing a one-time code, trying a service you don't trust yet. It is not a personal inbox.

- **Every inbox is public.** There are no accounts and no passwords. Anyone with the address can read or delete its mail.
- **All mail is deleted after 1 hour** and can't be recovered, not even by the person running the site.
- **Don't use it for anything sensitive or permanent.** That includes personal email, banking, work and health accounts, and any account you'll need to recover later, since the reset email will be gone.

**You use tmpmail at your own risk.** What you send to it, and any account you sign up for with it, is your responsibility. The software comes with no warranty (see [LICENSE](LICENSE)), and nobody running a tmpmail site is responsible for lost mail, lost account access, or mail read by someone else.

## What it protects

- **You, while reading mail.** Emails render in a sandbox where scripts can't run. Images and trackers stay blocked until you click **Show images**.
- **The site.** Attachments always download instead of opening as pages. Every page sends strict security headers (CSP, HSTS, no framing).
- **Abuse.** Big emails and executable attachments are rejected. Requests are rate limited per IP address, or per /64 block for IPv6:

  | What | Limit |
  | --- | --- |
  | Deletes (site + MCP) | 20 / minute |
  | MCP `wait_for_email` | 10 / minute |
  | All requests | ~120 / minute |
  | Mail to one address | 30 / minute, 200 stored |

- **AI agents.** The MCP server can do exactly what the website can, nothing more, and it can never send mail. Addresses it creates are hard to guess.

## Report a problem

Open a GitHub issue. If it's sensitive, use GitHub's private vulnerability reporting on this repo instead.
