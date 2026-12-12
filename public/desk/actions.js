// Behaviour for the doctor's desk. Wired by:
//   bindings.json -> dom-primitive-bindings (click, submit, input on #desk)
//   keyboard.json -> dom-primitive-bindings (keydown on document: shortcuts)
//   socket.json   -> ws-primitive-bindings  (state messages from the server)

import { appointments, snapshotFrom } from "/shared/api.js";
import { token } from "/shared/format.js";
import * as view from "./view.js";

export const state = {
  snapshot: { appointments: [], current: null, lastCalled: null, screens: 0 },
  filter: "all",
  query: "",
  showCompleted: false,
  editingId: null,
  menuId: null,
  flashId: null,
  hiddenIds: new Set(), // rows deleted locally, waiting for the Undo window to pass
  undo: null,           // function for the toast's Undo button
  live: null            // set by index.js: () => boolean
};

const $ = (id) => document.getElementById(id);
const visible = () => state.snapshot.appointments.filter((r) => !state.hiddenIds.has(r.id));
const find = (id) => visible().find((r) => r.id === id);

export function render() {
  const list = visible();
  if (state.editingId && !find(state.editingId)) {
    state.editingId = null;
    view.setFormMode(null);
  }
  view.renderTabs(list, state.filter);
  view.renderRows(list, state);
  view.renderServing({ ...state.snapshot, appointments: list });
  view.renderSide(state.snapshot.appointments, Boolean(state.editingId));
  view.renderScreens(state.snapshot.screens ?? 0);
}

/** Without a live socket, read the list over HTTP so the desk never shows stale data. */
async function refreshIfOffline() {
  if (state.live?.()) return;
  state.snapshot = { ...snapshotFrom(await appointments.list()), screens: 0 };
  render();
}

async function run(button, task) {
  if (button) button.disabled = true;
  try {
    await task();
    await refreshIfOffline();
  } catch (error) {
    view.toast(error.message);
  } finally {
    if (button?.isConnected) button.disabled = false;
  }
}

function offerUndo(message, undo) {
  state.undo = undo;
  view.toast(message, { undo });
}

// ---- status changes -------------------------------------------------------

async function call(row) {
  // One patient with the doctor at a time: finish the current one first.
  const current = state.snapshot.current;
  const finishing = current && current.id !== row.id ? current : null;
  if (finishing) await appointments.update(finishing.id, { status: "Completed" });
  await appointments.update(row.id, { status: "Called" });

  const message = finishing
    ? `Token ${token(finishing.number)} completed. Calling token ${token(row.number)}.`
    : `Calling token ${token(row.number)}, ${row.name}.`;
  offerUndo(message, async () => {
    await appointments.update(row.id, { status: "Waiting" });
    if (finishing) await appointments.update(finishing.id, { status: "Called" });
    view.toast(finishing ? `Back to token ${token(finishing.number)}.` : `Token ${token(row.number)} is back in the queue.`);
  });
}

async function callNext() {
  const next = visible().filter((r) => r.status === "Waiting").sort((a, b) => a.number - b.number)[0];
  if (!next) return view.toast("Nobody is waiting.");
  await call(next);
}

async function complete(row) {
  await appointments.update(row.id, { status: "Completed" });
  offerUndo(`Token ${token(row.number)} completed.`, async () => {
    await appointments.update(row.id, { status: "Called" });
    view.toast(`Token ${token(row.number)} is with the doctor again.`);
  });
}

async function recall(row) {
  await appointments.update(row.id, { status: "Called" });
  view.toast(`Announcing token ${token(row.number)} again.`);
}

async function backToQueue(row) {
  await appointments.update(row.id, { status: "Waiting" });
  view.toast(`Token ${token(row.number)} is back in the queue.`);
}

// Delete at once on screen, but only send it after the Undo window closes.
function softDelete(row) {
  state.hiddenIds.add(row.id);
  state.menuId = null;
  render();
  const timer = setTimeout(async () => {
    try {
      await appointments.remove(row.id);
      await refreshIfOffline();
    } catch (error) {
      view.toast(error.message);
    } finally {
      state.hiddenIds.delete(row.id);
      render();
    }
  }, 6000);
  offerUndo(`Token ${token(row.number)} deleted.`, () => {
    clearTimeout(timer);
    state.hiddenIds.delete(row.id);
    render();
    view.toast(`Token ${token(row.number)} restored.`);
  });
}

const rowActions = { call, complete, recall, wait: backToQueue };

function startEdit(row) {
  state.editingId = row.id;
  state.menuId = null;
  view.setFormMode(row);
  render();
  $("name").focus();
}

function closeMenu() {
  if (state.menuId === null) return false;
  state.menuId = null;
  render();
  return true;
}

// ---- actions referenced by bindings.json ------------------------------------

export const domActions = {
  onClick(event) {
    const button = event.target.closest("[data-action]");
    const action = button?.dataset.action;

    // Any click outside the open menu closes it.
    if (state.menuId !== null && action !== "menu" && !event.target.closest(".menu")) closeMenu();
    if (!button) return;
    const { id, filter } = button.dataset;

    switch (action) {
      case "filter":
        state.filter = filter;
        return render();
      case "toggle-completed":
        state.showCompleted = !state.showCompleted;
        return render();
      case "cancel-edit":
        state.editingId = null;
        view.setFormMode(null);
        return render();
      case "undo": {
        const undo = state.undo;
        state.undo = null;
        view.hideToast();
        if (undo) run(button, undo);
        return;
      }
      case "call-next":
        return run(button, callNext);
      case "menu":
        state.menuId = state.menuId === id ? null : id;
        render();
        if (state.menuId) document.querySelector(".menu [role=menuitem]")?.focus();
        return;
    }

    const row = find(id);
    if (!row) return;
    if (action === "edit") return startEdit(row);
    if (action === "delete") return softDelete(row);
    if (rowActions[action]) return run(button, () => rowActions[action](row));
  },

  onSubmit(event) {
    if (event.target.id !== "patient-form") return;
    event.preventDefault();
    const form = event.target;
    const input = { name: form.name.value, mobile: form.mobile.value };

    // Quick checks in the browser; the server checks again and has the final say.
    const errors = {};
    if (input.name.trim().length < 2) errors.name = "Enter the patient's name.";
    if (input.mobile.replace(/\D/g, "").length < 10) errors.mobile = "Enter a 10-digit mobile number.";
    view.setFieldErrors(errors);
    if (Object.keys(errors).length) return $(errors.name ? "name" : "mobile").focus();

    const button = $("submit");
    button.disabled = true;
    $("form-error").textContent = "";

    (async () => {
      try {
        if (state.editingId) {
          const row = await appointments.update(state.editingId, input);
          view.toast(`Token ${token(row.number)} updated.`);
          state.editingId = null;
          view.setFormMode(null);
        } else {
          const row = await appointments.create(input);
          state.flashId = row.id;
          view.showIssued(row);
          view.setFormMode(null);
        }
        $("name").focus();
        await refreshIfOffline();
        render();
      } catch (error) {
        if (error.field === "name" || error.field === "mobile") {
          view.setFieldErrors({ [error.field]: error.message });
          $(error.field).focus();
        } else {
          $("form-error").textContent = error.message;
        }
      } finally {
        button.disabled = false;
      }
    })();
  },

  onInput(event) {
    const field = event.target.name;
    if (field === "search") {
      state.query = event.target.value;
      return render();
    }
    if (field === "name" || field === "mobile") {
      $(`${field}-error`).textContent = "";
      event.target.removeAttribute("aria-invalid");
    }
  }
};

// ---- actions referenced by keyboard.json --------------------------------------

const typing = (el) => el.closest?.("input, textarea, select, [contenteditable=true]");

export const keyActions = {
  onKeydown(event) {
    if (event.key === "Escape") {
      if (closeMenu()) return;
      if (state.editingId) { state.editingId = null; view.setFormMode(null); return render(); }
      if (typing(event.target)) event.target.blur();
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey || typing(event.target)) return;

    const current = state.snapshot.current;
    const key = event.key.toLowerCase();
    if (key === "/") { event.preventDefault(); return $("name").focus(); }
    if (key === "n") { event.preventDefault(); return run(null, callNext); }
    if (key === "c" && current) { event.preventDefault(); return run(null, () => complete(current)); }
    if (key === "r" && current) { event.preventDefault(); return run(null, () => recall(current)); }
  }
};

// ---- actions referenced by socket.json --------------------------------------

export const socketActions = {
  onOpen() {},
  onState(message) {
    state.snapshot = message;
    render();
  },
  onClose() {}
};
