import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import type { ServerOptions } from "vite";

// The shared .env sits at the repository root, two levels above this package.
const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

const parseList = (value: string | undefined) =>
  (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

export default defineConfig(({ mode }) => {
  // Vite answers 403 "Blocked request. This host is not allowed." for every Host
  // header it does not know, so a tunnel domain has to be listed here. Reading it
  // from the root .env keeps the domain out of the repository and lets the same
  // tree run locally (empty list) and behind a tunnel (list set) unchanged.
  const fileEnv = loadEnv(mode, repoRoot, "");
  const publicHosts = parseList(fileEnv.PUBLIC_HOSTS);
  const devHost = fileEnv.DEV_HOST?.trim() || "127.0.0.1";

  const server: ServerOptions = {
    host: devHost,
    port: 5173,
    allowedHosts: publicHosts.length
      ? [...new Set([...publicHosts, "localhost", "127.0.0.1"])]
      : ["localhost", "127.0.0.1"],
    fs: { allow: [".."] },
    // Editors that save by writing a temporary folder inside the source tree
    // (".shell.css.<pid>.<uuid>.tmpdir") can leave a locked file behind; watching
    // it makes the dev server exit with EBUSY. Nothing worth reloading lives there.
    watch: { ignored: ["**/*.tmpdir/**", "**/.*.tmpdir/**"] },
    proxy: {
      "/api": "http://127.0.0.1:4000",
    },
  };

  // Behind the tunnel the page is served over https on the default port, so the
  // websocket has to speak wss on 443. Without a public host the local http/ws
  // defaults are left untouched.
  if (publicHosts.length) {
    server.hmr = { protocol: "wss", clientPort: 443 };
  }

  return {
    plugins: [react()],
    server,
  };
});
