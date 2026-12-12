// Rendering for the doctor's desk. Builds DOM with textContent only (no HTML strings),
// so patient names can never inject markup.

import { token, time, mobile, minutesSince } from "/shared/format.js";

const $ = (id) => document.getElementById(id);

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

const actionButton = (action, label, row, variant = "", extra = {}) =>
  h("button", {
    type: "button",
    class: `btn btn-small ${variant}`.trim(),
    data: { action, id: row.id },
    "aria-label": `${label} token ${token(row.number)}, ${row.name}`,
    ...extra
  }, label);

export const FILTERS = [
  { key: "all", label: "All" },
  { key: "Waiting", label: "Waiting" },
  { key: "Called", label: "Called" },
  { key: "Completed", label: "Completed" }
];

const EMPTY = {
  all: "No patients yet today. Register a patient to give the first token.",
  Waiting: "Nobody is waiting.",
  Called: "No patient is called right now.",
  Completed: "No completed consultations yet."
};

export function renderTabs(appointments, filter) {
  const counts = { all: appointments.length };
  for (const row of appointments) counts[row.status] = (counts[row.status] ?? 0) + 1;
  $("tabs").replaceChildren(...FILTERS.map(({ key, label }) =>
    h("button", {
      type: "button", role: "tab", class: "tab",
      "aria-selected": String(filter === key),
      data: { action: "filter", filter: key }
    }, label, h("span", { class: "tab-count", text: String(counts[key] ?? 0) }))
  ));
}

function rowActions(row, editingId) {
  if (row.status === "Waiting") {
    return [
      actionButton("call", "Call", row, "btn-brass"),
      actionButton("edit", "Edit", row, "btn-quiet", { "aria-pressed": String(editingId === row.id) }),
      actionButton("delete", "Delete", row, "btn-quiet btn-danger")
    ];
  }
  if (row.status === "Called") {
    return [
      actionButton("complete", "Complete", row, "btn-primary"),
      actionButton("recall", "Recall", row),
      actionButton("wait", "Back to queue", row, "btn-quiet")
    ];
  }
  return [h("span", { class: "done-at", text: `Done ${time(row.completedAt)}` })];
}

export function renderRows(appointments, filter, editingId, flashId) {
  const rows = filter === "all" ? appointments : appointments.filter((r) => r.status === filter);
  $("rows").replaceChildren(...rows.map((row) =>
    h("tr", { data: { id: row.id, status: row.status }, class: [row.id === flashId && "is-new", row.id === editingId && "is-editing"].filter(Boolean).join(" ") || null },
      h("td", { class: "col-token" }, h("span", { class: "token", text: token(row.number) })),
      h("td", {},
        h("span", { class: "patient-name", text: row.name }),
        h("span", { class: "patient-mobile", text: mobile(row.mobile) })),
      h("td", { class: "col-time", text: time(row.createdAt) }),
      h("td", { class: "col-status" }, h("span", { class: "pill", data: { status: row.status }, text: row.status })),
      h("td", { class: "col-actions" }, h("div", { class: "row-actions" }, rowActions(row, editingId)))
    )
  ));
  const empty = $("empty");
  empty.hidden = rows.length > 0;
  empty.textContent = EMPTY[filter];
}

export function renderServing({ appointments, current }) {
  const waiting = appointments.filter((r) => r.status === "Waiting");
  const next = waiting[0];
  const body = $("serving-body");

  const nextBlock = next
    ? h("div", { class: "serving-next" },
        h("p", { class: "serving-next-label", text: `${waiting.length} waiting` }),
        h("button", { type: "button", class: "btn btn-brass", data: { action: "call", id: next.id } },
          `Call next: ${token(next.number)} ${next.name}`))
    : h("div", { class: "serving-next" },
        h("p", { class: "serving-next-label", text: "Queue is empty" }),
        h("p", { class: "serving-next-hint", text: "New registrations will appear here." }));

  if (!current) {
    body.replaceChildren(
      h("div", { class: "serving-now is-idle" },
        h("span", { class: "serving-token", text: "—" }),
        h("div", { class: "serving-who" },
          h("p", { class: "serving-label", text: "Now serving" }),
          h("p", { class: "serving-name", text: "No one is called" }),
          h("p", { class: "serving-meta", text: next ? "Call the next patient when you are ready." : "Waiting for the first registration." }))),
      nextBlock);
    return;
  }

  body.replaceChildren(
    h("div", { class: "serving-now" },
      h("span", { class: "serving-token", text: token(current.number) }),
      h("div", { class: "serving-who" },
        h("p", { class: "serving-label", text: `Now serving, called ${minutesSince(current.calledAt) === "just now" ? "just now" : minutesSince(current.calledAt) + " ago"}` }),
        h("p", { class: "serving-name", text: current.name }),
        h("p", { class: "serving-meta", text: mobile(current.mobile) })),
      h("div", { class: "serving-actions" },
        actionButton("complete", "Complete", current, "btn-primary"),
        actionButton("recall", "Recall", current))),
    nextBlock);
}

export function setFieldErrors(errors = {}) {
  for (const field of ["name", "mobile"]) {
    const input = $(field);
    const message = errors[field] ?? "";
    $(`${field}-error`).textContent = message;
    input.toggleAttribute("aria-invalid", Boolean(message));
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

let toastTimer;
export function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.dataset.show = "";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => delete el.dataset.show, 3200);
}
