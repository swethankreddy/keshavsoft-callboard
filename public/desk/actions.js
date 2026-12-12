// Behaviour for the doctor's desk. Wired by:
//   bindings.json -> dom-primitive-bindings (click, submit, input on #desk)
//   socket.json   -> ws-primitive-bindings  (state messages from the server)

import { appointments, snapshotFrom } from "/shared/api.js";
import { token } from "/shared/format.js";
import * as view from "./view.js";

export const state = {
  snapshot: { appointments: [], current: null, lastCalled: null },
  filter: "all",
  editingId: null,
  flashId: null,
  live: null // set by index.js: () => boolean
};

const $ = (id) => document.getElementById(id);
const find = (id) => state.snapshot.appointments.find((r) => r.id === id);

export function render() {
  const { appointments: list } = state.snapshot;
  if (state.editingId && !find(state.editingId)) {
    state.editingId = null;
    view.setFormMode(null);
  }
  view.renderTabs(list, state.filter);
  view.renderRows(list, state.filter, state.editingId, state.flashId);
  view.renderServing(state.snapshot);
}

/** Without a live socket, read the list over HTTP so the desk never shows stale data. */
async function refreshIfOffline() {
  if (state.live?.()) return;
  state.snapshot = snapshotFrom(await appointments.list());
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

// ---- status changes -------------------------------------------------------

async function call(row) {
  // One patient with the doctor at a time: finish the current one first.
  const current = state.snapshot.current;
  if (current && current.id !== row.id) {
    await appointments.update(current.id, { status: "Completed" });
  }
  await appointments.update(row.id, { status: "Called" });
  view.toast(current && current.id !== row.id
    ? `Token ${token(current.number)} completed. Calling token ${token(row.number)}.`
    : `Calling token ${token(row.number)}, ${row.name}.`);
}

const statusActions = {
  call,
  complete: async (row) => {
    await appointments.update(row.id, { status: "Completed" });
    view.toast(`Token ${token(row.number)} completed.`);
  },
  recall: async (row) => {
    await appointments.update(row.id, { status: "Called" });
    view.toast(`Announcing token ${token(row.number)} again.`);
  },
  wait: async (row) => {
    await appointments.update(row.id, { status: "Waiting" });
    view.toast(`Token ${token(row.number)} is back in the queue.`);
  }
};

// Two-step delete: first press arms the button, second press within 3 s deletes.
function armOrDelete(button, row) {
  if (!button.hasAttribute("data-armed")) {
    button.setAttribute("data-armed", "");
    button.textContent = "Confirm delete";
    setTimeout(() => {
      if (!button.isConnected) return;
      button.removeAttribute("data-armed");
      button.textContent = "Delete";
    }, 3000);
    return;
  }
  return run(button, async () => {
    await appointments.remove(row.id);
    view.toast(`Token ${token(row.number)} deleted.`);
  });
}

// ---- actions referenced by bindings.json ------------------------------------

export const domActions = {
  onClick(event) {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const { action, id, filter } = button.dataset;

    if (action === "filter") {
      state.filter = filter;
      return render();
    }
    if (action === "cancel-edit") {
      state.editingId = null;
      view.setFormMode(null);
      return render();
    }

    const row = find(id);
    if (!row) return;

    if (action === "edit") {
      state.editingId = state.editingId === row.id ? null : row.id;
      view.setFormMode(state.editingId ? row : null);
      render();
      if (state.editingId) $("name").focus();
      return;
    }
    if (action === "delete") return armOrDelete(button, row);
    if (statusActions[action]) return run(button, () => statusActions[action](row));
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
    if (field === "name" || field === "mobile") {
      document.getElementById(`${field}-error`).textContent = "";
      event.target.removeAttribute("aria-invalid");
    }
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
