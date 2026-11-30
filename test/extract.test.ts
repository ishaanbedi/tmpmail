import { test } from "node:test";
import assert from "node:assert/strict";
import { extractCode } from "../worker/lib.ts";

type Case = { name: string; subject?: string; text?: string; html?: string; want: string | null };

const cases: Case[] = [
  {
    name: "Digits inside a magic-link token, real code in <code>",
    subject: "Log in to Acme Cloud",
    text: "WELCOME TO ACME CLOUD\n\nClick the link below to sign up. This link is valid for one hour and can only be used once.\n\nLogin https://acme.supabase.example/auth/v1/verify?token=f0c2b81e9d74a34962e5d07bb19c4fa3812ec6d0&type=signup\n\nor, enter this code directly:\n\n530718\n\nIf you have trouble signing up, visit our help center https://help.acme.example.\n\nWe will never ask you for this code.",
    html: '<p>Click the link below to sign up.</p><a href="https://acme.supabase.example/auth/v1/verify?token=f0c2b81e9d74a34962e5d07bb19c4fa3812ec6d0">Login</a><p>or, enter this code directly:</p><code style="font-size: 20px; letter-spacing: 0.3em">530718</code>',
    want: "530718",
  },
  {
    name: "HTML-only, code shown with letter-spacing, footer has postal address",
    html: '<h1>Confirm your email</h1><p>Enter the code below.</p><div style="font-size:32px;letter-spacing:8px;font-weight:700">829 114</div><p>Resend, 2261 Market Street #5039, San Francisco, CA 94114</p>',
    want: "829114",
  },
  {
    name: "Code in subject and body",
    subject: "Your Linear login code is 482913",
    text: "Your login code is 482913\n\nThis code expires in 10 minutes.",
    want: "482913",
  },
  {
    name: "Google style G- prefix",
    subject: "G-553901 is your Google verification code",
    text: "G-553901 is your Google verification code.",
    want: "553901",
  },
  {
    name: "Alphanumeric dashed code",
    subject: "Your Notion signup code",
    text: "Here is your temporary sign-up code: QKZM-7R2P\n\nIt expires in 15 minutes.",
    want: "QKZM-7R2P",
  },
  {
    name: "Spaced digits",
    text: "Your verification code:\n\n7 3 9 0 2 1\n\nDo not share it.",
    want: "739021",
  },
  {
    name: "Code after colon without space",
    text: "Security code:481516. Valid for 5 minutes.",
    want: "481516",
  },
  {
    name: "Order number and price must not win",
    subject: "Order #4829103 confirmed",
    text: "Thanks! Your order #4829103 for $1299 ships in 3 days. Use code SAVE10 next time.",
    want: null,
  },
  {
    name: "Magic link only, no code",
    subject: "Verify your email address",
    html: '<p>Almost done! Verify your email.</p><a href="https://github.com/users/demo/emails/123456/confirm_verification/xyz">Verify email address</a><p>Copyright 2026 GitHub</p>',
    want: null,
  },
  {
    name: "Plain chat email",
    subject: "Re: weekend plans",
    text: "Are we still on for Saturday at 7? I booked the table for 4 people. Call me at 415 555 0199.",
    want: null,
  },
  {
    name: "Year near 'code' word is not a code",
    text: "Our code of conduct was updated in 2026. Read it here.",
    want: null,
  },
  {
    name: "Code followed by 'is your code'",
    text: "804122 is your Instagram code. Don't share it.",
    want: "804122",
  },
  {
    name: "Bank email: card ending digits are not the code",
    text: "Your one-time passcode is 663201. It was requested for your card ending in 4421.",
    want: "663201",
  },
];

for (const c of cases) {
  test(c.name, () => {
    assert.equal(extractCode(c.subject ?? "", c.text ?? "", c.html ?? ""), c.want);
  });
}
