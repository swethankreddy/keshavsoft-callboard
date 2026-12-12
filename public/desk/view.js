// Rendering for the doctor's desk. Builds DOM with textContent only (no HTML strings),
// so patient names can never inject markup.

import { token, time, mobile, minutesBetween } from "/shared/format.js";

const $ = (id) => document.getElementById(id);
export const LONG_WAIT_MIN = 30;

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === "class") el.className = value;
    else if (key === "data") Object.assign(el.dataset, value);
    else if (key === "text") el.textContent = value;
    else el.setAttribute(key, value === true ? "" : value);
  }
  el.append(...children.flat().filter((c) => c != null && c !== false));
  return el;
}

const label = (row) => `token ${token(row.number)}, ${row.name}`;

// ---- ordering and filtering -------------------------------------------------

const ORDER = { Called: 0, Waiting: 1, Completed: 2 };

/** Work order: with the doctor, then the queue (oldest token first), then finished. */
export const workOrder = (list) =>
  [...list].sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.number - b.number);

export function matches(row, query) {
  if (!query) return true;
  const q = query.trim().toLowerCase();
  const digits = q.replace(/\D/g, "");
  return row.name.toLowerCase().includes(q)
    || (digits && row.mobile.includes(digits))
    || String(row.number) === q;
}

export const FILTERS = [
  { key: "all", label: "Active" },
  { key: "Waiting", label: "Waiting" },
  { key: "Completed", label: "Completed" }
];

export function renderTabs(list, filter) {
  const counts = {
    all: list.filter((r) => r.status !== "Completed").length,
    Waiting: list.filter((r) => r.status === "Waiting").length,
    Completed: list.filter((r) => r.status === "Completed").length
  };
  $("tabs").replaceChildren(...FILTERS.map(({ key, label: text }) =>
    h("button", {
      type: "button", role: "tab", class: "tab",
      "aria-selected": String(filter === key),
      data: { action: "filter", filter: key }
    }, text, h("span", { class: "tab-count", text: String(counts[key]) }))
  ));
}

// ---- one row ----------------------------------------------------------------

function waitCell(row, now) {
  if (row.status === "Waiting") {
    const min = minutesBetween(row.createdAt, now);
    const long = min >= LONG_WAIT_MIN;
    return h("td", { class: `col-time${long ? " is-long" : ""}` },
      long ? h("span", { class: "clock", "aria-hidden": "true" }) : null,
      h("span", { text: min < 1 ? "Just now" : `${min} min` }),
      long ? h("span", { class: "long-label", text: "Long wait" }) : null);
  }
  if (row.status === "Called") return h("td", { class: "col-time", text: `In since ${time(row.calledAt)}` });
  return h("td", { class: "col-time", text: `Done ${time(row.completedAt)}` });
}

function rowActions(row, menuId) {
  if (row.status === "Called") {
    return [
      h("button", { type: "button", class: "btn btn-small btn-quiet", data: { action: "wait", id: row.id }, "aria-label": `Send ${label(row)} back to the queue` }, "Back to queue")
    ];
  }
  if (row.status === "Waiting") {
    const open = menuId === row.id;
    return [
      h("button", { type: "button", class: "btn btn-small", data: { action: "call", id: row.id }, "aria-label": `Call ${label(row)} now` }, "Call"),
      h("div", { class: "menu-wrap" },
        h("button", {
          type: "button", class: "btn btn-small btn-quiet btn-icon",
          data: { action: "menu", id: row.id },
          "aria-haspopup": "menu", "aria-expanded": String(open),
          "aria-label": `More for ${label(row)}`
        }, h("span", { class: "dots", "aria-hidden": "true" })),
        open ? h("div", { class: "menu", role: "menu" },
          h("button", { type: "button", role: "menuitem", data: { action: "edit", id: row.id } }, "Edit details"),
          h("button", { type: "button", role: "menuitem", class: "is-danger", data: { action: "delete", id: row.id } }, "Delete")) : null)
    ];
  }
  return [];
}

function rowEl(row, ui, now) {
  const classes = [row.id === ui.flashId && "is-new", row.id === ui.editingId && "is-editing"].filter(Boolean).join(" ");
  return h("tr", { data: { id: row.id, status: row.status }, class: classes || null },
    h("td", { class: "col-token" }, h("span", { class: "token", text: token(row.number) })),
    h("td", {},
      h("span", { class: "patient-name", text: row.name }),
      h("span", { class: "patient-mobile num", text: mobile(row.mobile) })),
    waitCell(row, now),
    h("td", { class: "col-status" }, h("span", { class: "pill", data: { status: row.status }, text: row.status })),
    h("td", { class: "col-actions" }, h("div", { class: "row-actions" }, rowActions(row, ui.menuId))));
}

// ---- the list ---------------------------------------------------------------

const EMPTY = {
  all: "Nobody is waiting. Register a patient to give the next token.",
  Waiting: "Nobody is waiting.",
  Completed: "No completed consultations yet.",
  search: "No patient matches that search."
};

export function renderRows(list, ui, now = Date.now()) {
  const found = workOrder(list).filter((row) => matches(row, ui.query));
  const rows = [];
  let shown = 0;

  if (ui.filter === "Completed") {
    for (const row of found.filter((r) => r.status === "Completed")) { rows.push(rowEl(row, ui, now)); shown++; }
  } else {
    const active = found.filter((r) => (ui.filter === "all" ? r.status !== "Completed" : r.status === ui.filter));
    for (const row of active) { rows.push(rowEl(row, ui, now)); shown++; }

    // Finished patients stay out of the way: one folded group at the bottom.
    const done = ui.filter === "all" ? found.filter((r) => r.status === "Completed") : [];
    if (done.length) {
      const open = ui.showCompleted || Boolean(ui.query);
      rows.push(h("tr", { class: "fold" },
        h("td", { colspan: "5" },
          h("button", { type: "button", class: "fold-btn", data: { action: "toggle-completed" }, "aria-expanded": String(open) },
            h("span", { class: "chev", "aria-hidden": "true" }),
            `Completed today (${done.length})`))));
      if (open) for (const row of done) rows.push(rowEl(row, ui, now));
      shown += done.length;
    }
  }

  $("rows").replaceChildren(...rows);
  const empty = $("empty");
  const nothingActive = ui.filter === "all" && !found.some((r) => r.status !== "Completed");
  empty.hidden = !(shown === 0 || (nothingActive && !ui.query));
  empty.textContent = ui.query && shown === 0 ? EMPTY.search : EMPTY[ui.filter];
}

// ---- now serving --------------------------------------------------------------

export function renderServing({ appointments, current }, now = Date.now()) {
  const waiting = appointments.filter((r) => r.status === "Waiting").sort((a, b) => a.number - b.number);
  const next = waiting[0];
  const body = $("serving-body");

  const nextBlock = next
    ? h("div", { class: "serving-next" },
        h("p", { class: "serving-next-label", text: waiting.length === 1 ? "1 waiting" : `${waiting.length} waiting` }),
        h("button", { type: "button", class: "btn btn-brass btn-next", data: { action: "call-next" }, "aria-keyshortcuts": "N" },
          h("span", { class: "btn-next-text", text: `Call next: ${token(next.number)} ${next.name}` }),
          h("kbd", { text: "N" })))
    : h("div", { class: "serving-next" },
        h("p", { class: "serving-next-label", text: "Queue is empty" }),
        h("p", { class: "serving-next-hint", text: "New registrations will appear here." }));

  if (!current) {
    body.replaceChildren(
      h("div", { class: "serving-now is-idle" },
        h("span", { class: "serving-token", text: "—" }),
        h("div", { class: "serving-who" },
          h("p", { class: "serving-label", text: "Now serving" }),
          h("p", { class: "serving-name", text: "No one is with the doctor" }),
          h("p", { class: "serving-meta", text: next ? "Call the next patient when you are ready." : "Waiting for the first registration." }))),
      nextBlock);
    return;
  }

  const since = minutesBetween(current.calledAt, now);
  body.replaceChildren(
    h("div", { class: "serving-now" },
      h("span", { class: "serving-token", text: token(current.number) }),
      h("div", { class: "serving-who" },
        h("p", { class: "serving-label", text: since < 1 ? "Now serving, called just now" : `Now serving, called ${since} min ago` }),
        h("p", { class: "serving-name", text: current.name }),
        h("p", { class: "serving-meta num", text: mobile(current.mobile) })),
      h("div", { class: "serving-actions" },
        h("button", { type: "button", class: "btn btn-primary", data: { action: "complete", id: current.id }, "aria-keyshortcuts": "C" }, "Complete"),
        h("button", { type: "button", class: "btn", data: { action: "recall", id: current.id }, "aria-keyshortcuts": "R" }, "Recall"))),
    nextBlock);
}

// ---- side panel: next token + today so far -----------------------------------------

export function renderSide(list, editing) {
  const nextNumber = list.reduce((max, r) => Math.max(max, r.number), 0) + 1;
  $("next-token").replaceChildren(
    ...(editing ? [] : [h("span", { text: "Next token" }), h("b", { text: token(nextNumber) })]));

  const seen = list.filter((r) => r.calledAt);
  const waits = seen.map((r) => minutesBetween(r.createdAt, r.calledAt));
  const avg = waits.length ? Math.round(waits.reduce((a, b) => a + b, 0) / waits.length) : null;
  const items = [
    ["Waiting", String(list.filter((r) => r.status === "Waiting").length)],
    ["Seen", String(list.filter((r) => r.status === "Completed").length)],
    ["Average wait", avg == null ? "—" : `${avg} min`]
  ];
  $("summary").replaceChildren(...items.map(([term, value]) =>
    h("div", { class: "summary-item" }, h("dt", { text: term }), h("dd", { text: value }))));
}

export function renderScreens(count) {
  const el = $("screens");
  el.dataset.count = String(count);
  el.textContent = count === 0 ? "No display connected" : count === 1 ? "1 display connected" : `${count} displays connected`;
}

// ---- form -------------------------------------------------------------------

export function setFieldErrors(errors = {}) {
  for (const field of ["name", "mobile"]) {
    const message = errors[field] ?? "";
    $(`${field}-error`).textContent = message;
    $(field).toggleAttribute("aria-invalid", Boolean(message));
  }
}

export function setFormMode(row) {
  const editing = Boolean(row);
  $("form-title").textContent = editing ? `Edit token ${token(row.number)}` : "Register a patient";
  $("submit").textContent = editing ? "Save changes" : "Register and give token";
  $("cancel-edit").hidden = !editing;
  $("patient-form").dataset.mode = editing ? "edit" : "new";
  $("name").value = editing ? row.name : "";
  $("mobile").value = editing ? row.mobile : "";
  $("form-error").textContent = "";
  setFieldErrors();
}

export function showIssued(row) {
  $("issued").hidden = false;
  $("issued-number").textContent = token(row.number);
  $("issued-text").textContent = `Token given to ${row.name}. Tell the patient their number.`;
}

// ---- toast with optional Undo ---------------------------------------------------

let toastTimer;
export function toast(message, { undo = null, ms } = {}) {
  const el = $("toast");
  $("toast-text").textContent = message;
  $("toast-undo").hidden = !undo;
  el.dataset.show = "";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { delete el.dataset.show; $("toast-undo").hidden = true; }, ms ?? (undo ? 6000 : 3200));
}
export function hideToast() {
  clearTimeout(toastTimer);
  delete $("toast").dataset.show;
  $("toast-undo").hidden = true;
}
