// WebSocket hub on /ws. Every desk and display screen connects here.
//
// Messages sent to the browser (all JSON with a `type`, which is what
// ws-primitive-bindings routes on in the browser):
//   { type: "state",  date, appointments, current, lastCalled, screens }  on connect and after every change
//      (screens = how many waiting-room displays are connected, shown on the desk)
//   { type: "called", appointment }                               when a patient is called or recalled

import { WebSocketServer } from "ws";
import { readAll } from "../appointments/store.js";
import { snapshot } from "../appointments/rules.js";

export function createHub() {
  const wss = new WebSocketServer({ noServer: true });

  const send = (message, only) => {
    const text = JSON.stringify(message);
    for (const client of only ? [only] : wss.clients) {
      if (client.readyState === client.OPEN) client.send(text);
    }
  };

  const screens = () => [...wss.clients].filter((c) => c.role === "display" && c.readyState === c.OPEN).length;
  const state = async () => ({ type: "state", ...snapshot(await readAll()), screens: screens() });
  const broadcastState = async () => { const message = await state(); send(message); return message; };

  wss.on("connection", async (socket, request) => {
    socket.role = new URL(request.url, "http://localhost").searchParams.get("screen") === "display" ? "display" : "desk";
    socket.isAlive = true;
    socket.on("pong", () => { socket.isAlive = true; });
    // A display arriving or leaving changes the screen count every desk shows.
    if (socket.role === "display") {
      socket.on("close", () => { broadcastState().catch(() => {}); });
      return broadcastState();
    }
    // A screen that opens or reconnects (e.g. after a refresh) gets the full
    // current state straight away, so the called patient is never lost.
    send(await state(), socket);
  });

  // Drop connections that stopped answering (TV unplugged, laptop asleep).
  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (!socket.isAlive) { socket.terminate(); continue; }
      socket.isAlive = false;
      socket.ping();
    }
  }, 30_000);
  heartbeat.unref();

  return {
    /** Attach to the Node HTTP server created by @hono/node-server. */
    attach(server) {
      server.on("upgrade", (request, socket, head) => {
        const { pathname } = new URL(request.url, "http://localhost");
        if (pathname !== "/ws") return socket.destroy();
        wss.handleUpgrade(request, socket, head, (ws) => wss.emit("connection", ws, request));
      });
    },
    send,
    broadcastState,
    clients: () => wss.clients.size,
    screens,
    close() {
      clearInterval(heartbeat);
      for (const socket of wss.clients) socket.terminate();
      wss.close();
    }
  };
}
