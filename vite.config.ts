import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { cloudflare } from "@cloudflare/vite-plugin";

// CONFIG=<file> picks a config explicitly (handy with several deployments).
// Otherwise a git-ignored wrangler.local.jsonc (your own domains and
// resource IDs) takes precedence over the public wrangler.jsonc.
const configPath =
  process.env.CONFIG ?? (existsSync("wrangler.local.jsonc") ? "wrangler.local.jsonc" : "wrangler.jsonc");

export default defineConfig({
  plugins: [react(), tailwindcss(), cloudflare({ configPath })],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
});
