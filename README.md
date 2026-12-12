# Callboard: appointment registration and notification

KeshavSoft practical assessment, Task 2. A clinic desk registers patients and gives each one a token number. The doctor calls tokens in, and a waiting-room screen shows who is called, with a chime and a spoken announcement.

- **Doctor's desk** (`/desk/`): register a patient (name + mobile), get a token number, see today's list, search it, filter it, call the next patient with one button or the N key, recall, complete, send back to the queue, edit and delete. Call, Complete and Delete can be undone for a few seconds.
- **Waiting-room display** (`/display/`): the called token on a brass token disc, the patient's name and status, the next few tokens, the tokens called recently, a clock, the connection state, a visible "Announcing" mark while the voice plays, and a sound switch. Open it on as many screens as you like; the desk shows how many are connected.

**Live demo:** <https://callboard.swethank.com> (desk: [/desk/](https://callboard.swethank.com/desk/), display: [/display/](https://callboard.swethank.com/display/)). Open both, side by side or on two devices.

Data is stored in one JSON file. Every screen updates live over a WebSocket.

| Doctor's desk | Waiting-room display |
| --- | --- |
| ![Doctor's desk](docs/screenshots/desk.png) | ![Waiting-room display](docs/screenshots/display.png) |

<p><img src="docs/screenshots/desk-phone.png" alt="Doctor's desk on a phone" width="260"></p>

---

## Install and run

Requires **Node.js 22 or newer** (the tests use Node's built-in `WebSocket` client) and npm. `ws-primitive-bindings` isn't on npm, so `package.json` downloads it from KeshavSoft's GitHub, pinned to one commit so a later change there can't break this app.

```bash
git clone https://github.com/swethankreddy/keshavsoft-callboard.git
cd keshavsoft-callboard
npm install
npm start
```

Then open:

- Doctor's desk: <http://localhost:3000/desk/>
- Waiting-room display: <http://localhost:3000/display/> (open it in a second window, or on another device on the same network at `http://<your-ip>:3000/display/`)

Set `PORT` to use another port (`PORT=5651 npm start`, or put `PORT=5651` in a `.env` file).

**Try it in two minutes:**

1. Open the desk and the display side by side, and click **Turn on sound** on the display.
2. Register two patients on the desk. Each gets the next token number, and both appear under *Up next* on the display.
3. Press **Call next** (or the N key). The display shows the token and name, chimes, and reads the call aloud.
4. Press **Complete** (or C), then **Undo** in the message at the bottom. The patient is back with the doctor.
5. Refresh the display. It shows the current call again without repeating the announcement.
6. Open a second display window. The desk header changes to "2 displays connected", and both update together.

**Sound:** browsers block sound until someone clicks the page, so the display has a **Turn on sound** button. After a refresh, a single tap anywhere turns sound back on.

**Hosting.** `render.yaml` describes the live demo on Render's free plan: `npm ci`, then `npm start`, with `/api/health` as the health check. Render puts free services to sleep after 15 idle minutes, so `.github/workflows/keep-awake.yml` opens the health check every 10 minutes (it reads the address from the repository variable `LIVE_URL`). The demo's JSON file starts empty and is reset whenever the service is redeployed.

Other commands:

| Command | What it does |
| --- | --- |
| `npm test` | Starts the real server on a free port and tests the full flow over HTTP and WebSocket (the data file is backed up and restored). |
| `npm run generate` | Re-generates the CRUD layer from `spec/input/api.json` with `json-api-builder-create-endpoints`. Existing appointments are kept. |
| `npm run dev` | Starts the server and restarts it when files change. |

---

## KeshavSoft repositories and packages used

| Package (repository) | Where | What it does here |
| --- | --- | --- |
| [`json-api-builder-create-endpoints`](https://github.com/keshavsoft/json-api-builder-create-endpoints) (npm 1.7.1) | `scripts/generate.js` → `server/generated/` | **CRUD.** Stage 6 of KeshavSoft's JSON API Builder. From `spec/input/api.json` it generates the Hono router and one handler per operation (`list`, `create`, `read`, `update`, `delete`) that read and write `server/generated/data/appointments.json`. The generated files are committed unchanged. |
| [`ws-primitive-bindings`](https://github.com/keshavsoft/ws-primitive-bindings) (from GitHub, pinned to commit `1fde741`; it isn't on npm) | `public/shared/live.js`, `public/*/socket.json` | **Communication, browser side.** Each screen declares its socket wiring in `socket.json` (`open`, `close`, and messages routed by `type`: `state` and `called`), and `bindWs()` connects them to functions in `actions.js`. |
| [`dom-primitive-bindings`](https://github.com/keshavsoft/dom-primitive-bindings) (npm 1.9.1) | `public/*/bindings.json`, `public/*/index.js` | **UI events.** One delegated listener per event type on each screen's container (`bindEvents("desk", bindings, actions)`), declared in `bindings.json`. Buttons say what they do with `data-action`. |

Both browser packages are plain ES modules with no dependencies, so the server hands them to the browser from `node_modules` (`/vendor/...`) and no bundler is needed.

Both screens use the KeshavSoft **3-file pattern**: `bindings.json` (blueprint), `actions.js` (behaviour) and `index.js` (wiring only).

**Looked at but not used:**

- `json-api-builder-orchestrator` (the full 8-stage builder): its published CLI fails, see *Debugging notes*.
- `json-to-dom-table` and `json-to-dom-form`: these render read-only data tables and plain forms from JSON. The desk needs per-row action buttons that change with each row's status (Call / Complete / Recall…), which the table config has no place for. So the rows are built with a small DOM helper (`public/desk/view.js`) and the form is plain HTML.
- `appointment-notifier*` repositories: read to see how KeshavSoft wires Hono and sockets. No code was copied, because the brief rules out using a ready-made appointment app.

### Other dependencies, and why

| Dependency | Why |
| --- | --- |
| `hono`, `@hono/node-server` | The generated CRUD code is written for Hono, and KeshavSoft's own notifier apps use the same stack. `@hono/node-server` runs it on Node and serves the static files. |
| `ws` | The WebSocket **server**. `ws-primitive-bindings` covers the browser side only, and Node has no built-in WebSocket server. |

The chime (Web Audio API), the announcement (`speechSynthesis`), and the tests (`node:test`, Node's built-in `fetch` and `WebSocket`) use only standard APIs.

---

## Architecture

```
            Doctor's desk (browser)                       Waiting-room display(s) (browser)
   bindings.json ─ dom-primitive-bindings           bindings.json ─ dom-primitive-bindings
   socket.json  ─ ws-primitive-bindings             socket.json  ─ ws-primitive-bindings
        │  fetch  /api/v1/appointments                     ▲
        │                                                  │  { type: "state" } / { type: "called" }
        ▼                                                  │
 ┌───────────────────────────── Node server (server/) ─────┴──────────────────────────┐
 │  Hono app                                                                          │
 │   /api/v1/appointments/*                                                           │
 │     1. appointmentRules middleware   server/appointments/                          │
 │          - one write at a time (queue), so two registrations never share a number  │
 │          - checks name + mobile, gives the next token number for today            │
 │          - checks status changes: Waiting → Called → Completed                     │
 │     2. generated CRUD handler        server/generated/  (json-api-builder)         │
 │          - reads / writes data/appointments.json                                   │
 │     3. after a successful write → hub.broadcastState() (+ "called" on a call)     │
 │   /ws  WebSocket hub (ws)            server/realtime/hub.js                        │
 │          - sends the full state to every screen as soon as it connects             │
 └────────────────────────────────────────────────────────────────────────────────────┘
```

**Why a middleware in front of generated code:** the generated handlers do plain CRUD and stay exactly as the generator wrote them, so `npm run generate` can always be re-run. Rules that belong to this app go in the layer in front: token numbers, validation, allowed status changes, the write queue and the live broadcast.

### Appointment record (`server/generated/data/appointments.json`)

```json
{
  "id": "6be9bb36-…",
  "number": 1,
  "date": "2026-12-12",
  "name": "Ravi Kumar",
  "mobile": "9848022338",
  "status": "Waiting",
  "createdAt": "2026-12-12T04:08:24.868Z",
  "calledAt": null,
  "completedAt": null
}
```

Token numbers start again at 1 every day. Mobile numbers are stored as 10 digits; `+91 98480-22338` is accepted and cleaned. One mobile number can hold only one open token per day.

### API

| Method | Path | Body | Result |
| --- | --- | --- | --- |
| GET | `/api/v1/appointments` | | All appointments |
| POST | `/api/v1/appointments` | `{ name, mobile }` | `201` new appointment with its token number. `400` invalid field, `409` this number already has an open token today |
| GET | `/api/v1/appointments/:id` | | One appointment, or `404` |
| PUT | `/api/v1/appointments/:id` | any of `{ name, mobile, status }` | Updated appointment. `409` if the status change isn't allowed |
| DELETE | `/api/v1/appointments/:id` | | `{ deleted: true }` |

Errors look like `{ "error": "Enter a 10-digit mobile number starting with 6, 7, 8 or 9.", "field": "mobile" }`, and the desk shows the message under the field it names.

**Status changes:** `Waiting → Called`, `Called → Completed`, `Called → Waiting` (back to the queue), `Called → Called` (recall: the display announces it again). `Completed → Called` is allowed only within 2 minutes of completing, so the desk's **Undo** can reopen a consultation; it keeps the original call time and is not announced again. After that, Completed is final. When the desk calls a new patient while another is still Called, the desk completes the current one first.

### WebSocket messages (`/ws`)

Screens connect to `/ws?screen=display` or `/ws?screen=desk`. The server counts displays so the desk can warn "No display connected" before anyone is called into an empty room.

| `type` | When | Body |
| --- | --- | --- |
| `state` | on connect, and after every change | `{ date, appointments, current, lastCalled, screens }`, where `screens` is the number of open displays |
| `called` | a patient is called or recalled | `{ appointment }`: the display plays the chime and says "Token number 3. Mohammed Irfan, please go to doctor's room 1." |

---

## Features checklist

| Brief | Where |
| --- | --- |
| Register with name and mobile | Desk form; checked in the browser and again on the server |
| Generate an appointment number | Middleware: next number for today, inside the write queue |
| Save in a JSON file | `server/generated/data/appointments.json` via the generated handlers |
| Display registered appointments | Desk table: Active / Waiting / Completed tabs with counts, search by name, mobile or token; completed patients fold away |
| Call with a button | **Call next** (one brass button, or the N key), and **Call** on any waiting row |
| Status Waiting / Called / Completed | Pills on the desk; **Complete**, **Recall**, **Back to queue** |
| Display shows the current call, name and number | Brass token disc + name + status pill |
| Display updates when the doctor calls | `called` / `state` messages over the WebSocket |
| Latest status | Status pill and an instruction line ("Please go to doctor's room 1 now.") |
| Bonus: notification sound | Web Audio chime |
| Bonus: WebSocket real-time updates | `ws` server + `ws-primitive-bindings` |
| Bonus: audio announcements | `speechSynthesis`, Indian English voice where available |
| Bonus: multiple display screens | Every open display receives every broadcast |
| Bonus: recovery after refresh | The server sends the full state when a screen connects; a refresh shows the current call without announcing it again |
| Edit and delete | In each row's ⋯ menu. Edit fills the form; delete hides the row at once and is only sent to the server after 6 seconds, so **Undo** can cancel it |

Plus: automatic reconnect with back-off and a connection indicator on both screens; the desk falls back to HTTP reads while the socket is down. Patient names are written with `textContent`, so a name can never inject HTML. Keyboard focus is visible, reduced motion is respected, and the desk works on phones.

**Keyboard shortcuts on the desk:** N call next, C complete, R recall, / new patient, Esc leave a field, close a menu or cancel an edit. Shortcuts are ignored while typing in a field.

**Waiting time:** each waiting row shows minutes since registration. After 30 minutes it turns amber with a clock mark and the words "Long wait". The side panel shows how many are waiting, how many were seen and the average wait.

---

## Debugging notes

Problems found while building, and how they were fixed:

1. **`json-api-builder-orchestrator` CLI fails as published.** It imports `{ createFiles }` from `json-api-builder-create-files`, but `^1.0.0` now installs 1.3.1, which only has a default export: `SyntaxError: ... does not provide an export named 'createFiles'`. Stage 6 (`createEndpoints`) still works on its own, so this project calls it directly in `scripts/generate.js`.
2. **Stage 5 (`buildApp`) output doesn't run.** The generated `app.js` calls `serve()` without importing it, and imports `./api/routes.js`, which only stages 1–4 would create. `server/app.js` is therefore written by hand and mounts the generated router itself.
3. **The generator overwrites the data file on every run.** It copies the seed over the live JSON file. `scripts/generate.js` saves the live file first and puts it back.
4. **Middleware ran twice and deadlocked.** In Hono, `app.use("/x/*")` also matches `/x`. Registering both `/x` and `/x/*` ran the rules twice for a POST; the second run waited for the write queue held by the first, and the request never finished. Fixed by registering `/*` only.
5. **Changing the parsed body did nothing.** Hono caches the request body as *text* and parses it again on every `c.req.json()`, so the generated handler never saw the middleware's changes. The middleware now writes the checked JSON into `c.req.bodyCache.text`.
6. **No `:id` in middleware.** Middleware mounted on `/*` has no route params, so the id is read from the path.
7. **`dom-primitive-bindings` README vs. v9.** The README example uses `{ event, selector, action }`, but v9 (what npm installs) accepts only `{ event, action }` and throws on any other key. Bindings here follow v9; each action finds the pressed button with `event.target.closest("[data-action]")`.
8. **`hidden` didn't hide.** Component `display:` rules override the `hidden` attribute; `[hidden] { display: none !important; }` in `base.css` fixes it.
9. **Lost updates under load.** The generated handlers read, change and write the whole file. Two registrations at the same moment could get the same token number. All writes now go through one queue (`server/appointments/store.js`), and a test fires 8 registrations at once and checks the 8 numbers are different.

---

## Project layout

```
spec/input/api.json              CRUD definition read by json-api-builder-create-endpoints
spec/input/data/appointments.json  seed data (empty list)
scripts/generate.js              runs the generator, keeps live data
server/
  index.js                       starts Hono + WebSocket hub
  app.js                         routes: API, /vendor (KeshavSoft browser libs), static screens
  appointments/rules.js          pure rules: validation, token numbers, status changes, snapshot
  appointments/store.js          read the JSON file, write queue
  appointments/middleware.js     rules → generated handler → broadcast
  realtime/hub.js                WebSocket server on /ws
  generated/                     generated by json-api-builder-create-endpoints (do not edit)
public/
  shared/                        base.css (Graphite & Brass tokens), api.js, live.js, format.js
  desk/                          index.html, desk.css, bindings.json, socket.json, actions.js, view.js, index.js
  display/                       index.html, display.css, bindings.json, socket.json, actions.js, sound.js, index.js
test/flow.test.js                end-to-end test over HTTP + WebSocket
docs/screenshots/                README images
```

## Design notes

The display is read from across a room by patients of every age, so the whole UI uses **Atkinson Hyperlegible Next**, a typeface made for low-vision readers. The called token is drawn as a **brass token disc**, like the numbered tokens clinics hand out. It is the one bold element; everything else stays quiet: graphite, warm paper and brass. Status is always shown as a word plus a colour, never colour alone. There is one animation: the disc settles in with a shine when a new token is called, and it reduces to a simple fade when the system asks for reduced motion.

**Colour.** The palette was refined with a colour-expert pass and is defined in OKLCH in `public/shared/base.css`: reference tokens (graphite, paper, brass, green, amber, red) map to semantic tokens (`--ink`, `--surface`, `--brass`, `--wait`, `--done`, `--late`, `--danger`), and components use only the semantic ones. Every text pair was checked against WCAG: body text 15:1, secondary text at least 4.8:1, brass text on white 6.9:1, ink on the brass button 4.9:1; on the TV, text is 13:1 and the dim text 6.7:1. Amber "long wait" and brass "called" are close in hue, so long wait never relies on colour: it always carries the clock mark and the words.

**UX changes after the first review.** One primary action per screen (the brass **Call next**); rare actions (edit, delete) moved into a ⋯ menu; confirmations replaced with Undo; completed patients folded away so the active queue stays short; a display-count warning in the header.
