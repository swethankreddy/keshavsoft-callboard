// Hono middleware placed in front of the generated CRUD router.
//
//   request -> rules (validate, fill in number/status/timestamps)
//           -> generated handler (reads and writes the JSON file)
//           -> broadcast (send the new state to every open screen)
//
// The generated handlers stay exactly as json-api-builder-create-endpoints wrote them.

import { readAll, exclusive } from "./store.js";
import { newAppointment, appointmentUpdate } from "./rules.js";

const fail = (c, result) => c.json({ error: result.error, field: result.field ?? null }, result.status ?? 400);

/**
 * Hands the checked record to the generated handler.
 * Hono caches the request body as text and re-parses it on every
 * `c.req.json()` call, so changing the parsed object has no effect. Writing the
 * checked JSON into the text cache means the handler's own
 * `await c.req.json()` returns exactly what the rules approved.
 */
function replaceBody(c, next) {
  c.req.bodyCache = { text: Promise.resolve(JSON.stringify(next)) };
}

export function appointmentRules(hub) {
  return async (c, next) => {
    const method = c.req.method;
    if (method === "GET") return next();

    return exclusive(async () => {
      let announce = null;

      if (method === "POST" || method === "PUT") {
        const body = await c.req.json().catch(() => null);
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          return c.json({ error: "Send the appointment as a JSON object." }, 400);
        }
        const rows = await readAll();

        if (method === "POST") {
          const result = newAppointment(body, rows);
          if (result.error) return fail(c, result);
          replaceBody(c, result.row);
        } else {
          // Mounted on "/*", so there is no :id param here; read it from the path.
          const id = decodeURIComponent(c.req.path.split("/").filter(Boolean).pop() ?? "");
          const current = rows.find((row) => String(row.id) === id);
          if (!current) return c.json({ error: "No appointment with that id." }, 404);
          const result = appointmentUpdate(body, current);
          if (result.error) return fail(c, result);
          replaceBody(c, result.changes);
          if (result.called) announce = current.id;
        }
      }

      await next();

      if (c.res.status < 300) {
        const state = await hub.broadcastState();
        if (announce) {
          const appointment = state.appointments.find((row) => row.id === announce);
          if (appointment) hub.send({ type: "called", appointment });
        }
      }
    });
  };
}
