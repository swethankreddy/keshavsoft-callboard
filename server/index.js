// Entry point: `npm start`.

import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { createHub } from "./realtime/hub.js";

if (typeof process.loadEnvFile === "function") {
  try { process.loadEnvFile(); } catch (error) { if (error.code !== "ENOENT") throw error; }
}

export function start(port = Number(process.env.PORT ?? 3000)) {
  const hub = createHub();
  const app = createApp(hub);
  const server = serve({ fetch: app.fetch, port, hostname: "0.0.0.0" });
  hub.attach(server);
  return { server, hub };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { server } = start();
  server.on("listening", () => {
    const { port } = server.address();
    console.log(`Callboard running on http://localhost:${port}`);
    console.log(`  Doctor desk:     http://localhost:${port}/desk/`);
    console.log(`  Waiting display: http://localhost:${port}/display/`);
  });
}
