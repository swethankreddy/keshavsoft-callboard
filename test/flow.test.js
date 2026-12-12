// End-to-end test of the real server: HTTP CRUD + WebSocket messages.
// Run with `npm test`. The live data file is backed up and restored.

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { once } from "node:events";
import { start } from "../server/index.js";
import { DATA_FILE } from "../server/appointments/store.js";

let base, wsUrl, server, hub, backup;

before(async () => {
  backup = await readFile(DATA_FILE, "utf8");
  await writeFile(DATA_FILE, "[]\n");
  ({ server, hub } = start(0));
  await once(server, "listening");
  const { port } = server.address();
  base = `http://localhost:${port}`;
  wsUrl = `ws://localhost:${port}/ws`;
});

after(async () => {
  hub.close();
  server.close();
  await writeFile(DATA_FILE, backup);
});

const api = async (method, path, body) => {
  const res = await fetch(base + path, {
    method,
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, body: await res.json() };
};

/** Opens a socket and collects every JSON message it receives. */
async function listen() {
  const socket = new WebSocket(wsUrl + "?screen=desk");
  const messages = [];
  const waiters = [];
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    messages.push(message);
    for (const w of [...waiters]) if (w.match(message)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(message); }
  });
  const next = (type) => new Promise((resolve, reject) => {
    const found = messages.find((m) => m.type === type && !m.seen);
    if (found) { found.seen = true; return resolve(found); }
    const timer = setTimeout(() => reject(new Error(`no ${type} message`)), 2000);
    waiters.push({ match: (m) => m.type === type && (m.seen = true), resolve: (m) => { clearTimeout(timer); resolve(m); } });
  });
  await once(socket, "open");
  return { socket, next };
}

test("register, list, call, complete, edit and delete", async () => {
  const display = await listen();
  const first = await display.next("state");
  assert.equal(first.appointments.length, 0, "display gets the state as soon as it connects");

  const a = await api("POST", "/api/v1/appointments", { name: "  Ravi   Kumar ", mobile: "+91 98480 22338" });
  assert.equal(a.status, 201);
  assert.equal(a.body.number, 1);
  assert.equal(a.body.name, "Ravi Kumar");
  assert.equal(a.body.mobile, "9848022338");
  assert.equal(a.body.status, "Waiting");

  const b = await api("POST", "/api/v1/appointments", { name: "Lakshmi Devi", mobile: "7013456789" });
  assert.equal(b.body.number, 2, "token numbers go up by one");

  const stored = JSON.parse(await readFile(DATA_FILE, "utf8"));
  assert.equal(stored.length, 2, "appointments are saved in the JSON file");

  const list = await api("GET", "/api/v1/appointments");
  assert.equal(list.body.length, 2);

  // Call: the display gets a "called" message with the patient.
  const call = await api("PUT", `/api/v1/appointments/${a.body.id}`, { status: "Called" });
  assert.equal(call.status, 200);
  assert.ok(call.body.calledAt);
  const called = await display.next("called");
  assert.equal(called.appointment.number, 1);
  assert.equal(called.appointment.name, "Ravi Kumar");

  // A screen that connects now (e.g. after a refresh) recovers the current call.
  const late = await listen();
  const recovered = await late.next("state");
  assert.equal(recovered.current.id, a.body.id);
  late.socket.close();

  const done = await api("PUT", `/api/v1/appointments/${a.body.id}`, { status: "Completed" });
  assert.equal(done.body.status, "Completed");
  assert.ok(done.body.completedAt);

  const edit = await api("PUT", `/api/v1/appointments/${b.body.id}`, { name: "Lakshmi Devi K" });
  assert.equal(edit.body.name, "Lakshmi Devi K");
  assert.equal(edit.body.number, 2, "editing keeps the token number");

  const del = await api("DELETE", `/api/v1/appointments/${b.body.id}`);
  assert.equal(del.status, 200);
  assert.equal((await api("GET", `/api/v1/appointments/${b.body.id}`)).status, 404);

  display.socket.close();
});

test("rejects bad input and wrong status changes", async () => {
  assert.equal((await api("POST", "/api/v1/appointments", { name: "R", mobile: "9848022338" })).body.field, "name");
  assert.equal((await api("POST", "/api/v1/appointments", { name: "Ravi", mobile: "12345" })).body.field, "mobile");

  const p = await api("POST", "/api/v1/appointments", { name: "Sita Ram", mobile: "9000000001" });
  const dup = await api("POST", "/api/v1/appointments", { name: "Sita Ram", mobile: "9000000001" });
  assert.equal(dup.status, 409, "one open token per mobile number per day");

  const skip = await api("PUT", `/api/v1/appointments/${p.body.id}`, { status: "Completed" });
  assert.equal(skip.status, 409, "Waiting can't jump to Completed without being called");

  const fake = await api("PUT", `/api/v1/appointments/${p.body.id}`, { status: "Lost" });
  assert.equal(fake.status, 400);

  const number = await api("PUT", `/api/v1/appointments/${p.body.id}`, { number: 99 });
  assert.equal(number.status, 400, "token numbers can't be edited");
});

test("simultaneous registrations get different token numbers", async () => {
  const results = await Promise.all(
    Array.from({ length: 8 }, (_, i) => api("POST", "/api/v1/appointments", { name: `Patient ${"ABCDEFGH"[i]}`, mobile: `98765432${10 + i}` }))
  );
  const numbers = results.map((r) => r.body.number);
  assert.equal(new Set(numbers).size, 8, `got ${numbers}`);
});

test("Undo of Complete reopens the consultation without a new announcement", async () => {
  const p = await api("POST", "/api/v1/appointments", { name: "Undo Patient", mobile: "9111111111" });
  const called = await api("PUT", `/api/v1/appointments/${p.body.id}`, { status: "Called" });
  await api("PUT", `/api/v1/appointments/${p.body.id}`, { status: "Completed" });
  const reopened = await api("PUT", `/api/v1/appointments/${p.body.id}`, { status: "Called" });
  assert.equal(reopened.status, 200);
  assert.equal(reopened.body.completedAt, null);
  assert.equal(reopened.body.calledAt, called.body.calledAt, "same consultation, not a new call");

  // After the 2-minute window, Completed is final.
  await api("PUT", `/api/v1/appointments/${p.body.id}`, { status: "Completed" });
  const rows = JSON.parse(await readFile(DATA_FILE, "utf8"));
  rows.find((r) => r.id === p.body.id).completedAt = new Date(Date.now() - 3 * 60_000).toISOString();
  await writeFile(DATA_FILE, JSON.stringify(rows));
  const late = await api("PUT", `/api/v1/appointments/${p.body.id}`, { status: "Called" });
  assert.equal(late.status, 409);
});

test("desks are told how many displays are connected", async () => {
  const desk = await listen();
  assert.equal((await desk.next("state")).screens, 0);
  const tv = new WebSocket(wsUrl + "?screen=display");
  assert.equal((await desk.next("state")).screens, 1);
  tv.close();
  assert.equal((await desk.next("state")).screens, 0);
  desk.socket.close();
});
