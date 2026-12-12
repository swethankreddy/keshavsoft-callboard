// Business rules for appointments. Pure functions: no files, no HTTP.
// The middleware calls these before handing a request to the generated CRUD handlers.

import { randomUUID } from "node:crypto";

export const STATUS = Object.freeze({
  WAITING: "Waiting",
  CALLED: "Called",
  COMPLETED: "Completed"
});

// Which status changes the desk may make. Called -> Called is a "recall":
// the same patient is announced again. Completed -> Called is only the desk's
// "Undo" right after pressing Complete (see UNDO_MS); it is not announced.
const ALLOWED = {
  Waiting: ["Called"],
  Called: ["Called", "Waiting", "Completed"],
  Completed: ["Called"]
};

export const UNDO_MS = 2 * 60 * 1000;

/** Local calendar date, e.g. "2026-12-12". Token numbers restart every day. */
export const today = (now = new Date()) => now.toLocaleDateString("en-CA");

export function cleanName(value) {
  if (typeof value !== "string") return { error: "Enter the patient's name." };
  const name = value.trim().replace(/\s+/g, " ");
  if (name.length < 2) return { error: "Enter the patient's name (at least 2 letters)." };
  if (name.length > 60) return { error: "Keep the name under 60 characters." };
  if (!/^[\p{L}][\p{L} .'-]*$/u.test(name)) return { error: "Use letters, spaces, dots or apostrophes in the name." };
  return { value: name };
}

/** Indian mobile numbers: 10 digits starting 6-9. Accepts +91, 0, spaces and dashes. */
export function cleanMobile(value) {
  if (typeof value !== "string" && typeof value !== "number") return { error: "Enter a 10-digit mobile number." };
  let digits = String(value).replace(/[\s-]/g, "");
  digits = digits.replace(/^(\+91|0091|91(?=\d{10}$)|0(?=\d{10}$))/, "");
  if (!/^[6-9]\d{9}$/.test(digits)) return { error: "Enter a 10-digit mobile number starting with 6, 7, 8 or 9." };
  return { value: digits };
}

/** Next token number for today: highest number issued today + 1. */
export function nextNumber(rows, date = today()) {
  return rows
    .filter((row) => row.date === date)
    .reduce((max, row) => Math.max(max, Number(row.number) || 0), 0) + 1;
}

/**
 * Builds the full record for a new registration.
 * Returns { row } or { error }.
 */
export function newAppointment(input, rows, now = new Date()) {
  if (!input || typeof input !== "object") return { error: "Send the name and mobile number as JSON." };
  const name = cleanName(input.name);
  if (name.error) return { error: name.error, field: "name" };
  const mobile = cleanMobile(input.mobile);
  if (mobile.error) return { error: mobile.error, field: "mobile" };

  const date = today(now);
  const duplicate = rows.find((row) => row.date === date && row.mobile === mobile.value && row.status !== STATUS.COMPLETED);
  if (duplicate) {
    return { error: `This number already has token ${duplicate.number} today.`, field: "mobile", status: 409 };
  }

  return {
    row: {
      id: randomUUID(),
      number: nextNumber(rows, date),
      date,
      name: name.value,
      mobile: mobile.value,
      status: STATUS.WAITING,
      createdAt: now.toISOString(),
      calledAt: null,
      completedAt: null
    }
  };
}

/**
 * Checks an update (edit details and/or change status) against the stored row.
 * Returns { changes, called } or { error }. `called` is true when this update
 * should be announced on the display (a new call or a recall).
 */
export function appointmentUpdate(input, current, now = new Date()) {
  if (!input || typeof input !== "object") return { error: "Send the changes as JSON." };
  const changes = {};

  if ("name" in input) {
    const name = cleanName(input.name);
    if (name.error) return { error: name.error, field: "name" };
    changes.name = name.value;
  }
  if ("mobile" in input) {
    const mobile = cleanMobile(input.mobile);
    if (mobile.error) return { error: mobile.error, field: "mobile" };
    changes.mobile = mobile.value;
  }

  let called = false;
  if ("status" in input) {
    const next = input.status;
    if (!Object.values(STATUS).includes(next)) {
      return { error: `Status must be Waiting, Called or Completed.`, field: "status" };
    }
    if (!ALLOWED[current.status]?.includes(next)) {
      return { error: `Token ${current.number} is ${current.status}; it can't move to ${next}.`, field: "status", status: 409 };
    }
    changes.status = next;
    if (current.status === STATUS.COMPLETED) {
      // Undo of Complete: reopen the same consultation, no new announcement.
      const age = now - new Date(current.completedAt ?? 0);
      if (!(age <= UNDO_MS)) {
        return { error: `Token ${current.number} was completed more than 2 minutes ago and can't be reopened.`, field: "status", status: 409 };
      }
      changes.completedAt = null;
      return { changes, called: false };
    }
    if (next === STATUS.CALLED) {
      changes.calledAt = now.toISOString();
      called = true;
    }
    if (next === STATUS.COMPLETED) changes.completedAt = now.toISOString();
    if (next === STATUS.WAITING) changes.calledAt = null;
  }

  if (Object.keys(changes).length === 0) return { error: "Nothing to change. Send name, mobile or status." };
  return { changes, called };
}

/** What every screen needs: today's list (oldest first) and the patient now called. */
export function snapshot(rows, date = today()) {
  const appointments = rows
    .filter((row) => row.date === date)
    .sort((a, b) => a.number - b.number);

  const byCall = appointments
    .filter((row) => row.calledAt)
    .sort((a, b) => b.calledAt.localeCompare(a.calledAt));

  return {
    date,
    appointments,
    current: byCall.find((row) => row.status === STATUS.CALLED) ?? null,
    lastCalled: byCall[0] ?? null
  };
}
