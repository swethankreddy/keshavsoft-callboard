// Builds the HTTP app: generated CRUD API + static screens + KeshavSoft browser libraries.

import { Hono } from "hono";
import { serveStatic } from "@hono/node-server/serve-static";
import { fileURLToPath } from "node:url";
import path from "node:path";

import appointmentRoutes from "./generated/api/v1/appointments/end-points.js";
import { appointmentRules } from "./appointments/middleware.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fromRoot = (p) => path.relative(process.cwd(), path.join(root, p)) || ".";

// KeshavSoft browser packages are plain ES modules with no dependencies,
// so the browser imports them straight from node_modules. No bundler needed.
const vendor = {
  "dom-primitive-bindings": "node_modules/dom-primitive-bindings/src",
  "ws-primitive-bindings": "node_modules/ws-primitive-bindings/src"
};

export function createApp(hub) {
  const app = new Hono();

  // 1. Business rules + live broadcast wrap the generated CRUD router.
  //    One registration: in Hono "/x/*" also matches "/x" itself. Registering
  //    both paths ran the middleware twice and the second run waited forever
  //    for the write queue the first run was holding.
  app.use("/api/v1/appointments/*", appointmentRules(hub));
  app.route("/api/v1/appointments", appointmentRoutes);

  app.get("/api/health", (c) => c.json({ ok: true, connections: hub.clients(), displays: hub.screens() }));

  // 2. KeshavSoft libraries for the browser.
  for (const [name, dir] of Object.entries(vendor)) {
    app.use(`/vendor/${name}/*`, serveStatic({
      root: fromRoot(dir),
      rewriteRequestPath: (p) => p.replace(`/vendor/${name}`, "")
    }));
  }

  // 3. The two screens.
  app.get("/desk", (c) => c.redirect("/desk/"));
  app.get("/display", (c) => c.redirect("/display/"));
  app.use("/*", serveStatic({ root: fromRoot("public") }));

  app.notFound((c) => c.req.path.startsWith("/api/")
    ? c.json({ error: "Not found" }, 404)
    : c.text("Not found", 404));

  app.onError((error, c) => {
    console.error(error);
    return c.json({ error: "Something went wrong on the server. Check the server log." }, 500);
  });

  return app;
}
