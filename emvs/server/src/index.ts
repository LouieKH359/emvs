import { createApp } from "./app.js";
import { ensureDefaultAdmin } from "./auth/signIn.js";
import { closePool } from "./db/pool.js";
import { migrate } from "./db/migrate.js";
import { env } from "./env.js";

await migrate();
await ensureDefaultAdmin(env.adminAccount, env.adminPassword);

const server = createApp().listen(env.port, () => {
  console.log(`API listening on ${env.port}`);
});

async function shutdown(): Promise<void> {
  server.close();
  await closePool();
}

process.on("SIGINT", () => {
  void shutdown();
});
process.on("SIGTERM", () => {
  void shutdown();
});
