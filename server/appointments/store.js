// Read access to the JSON file the generated handlers write to, plus a write lock.

import { readFile } from "node:fs/promises";

// Same file the generated handlers use (server/generated/data/appointments.json).
export const DATA_FILE = new URL("../generated/data/appointments.json", import.meta.url);

export async function readAll() {
  return JSON.parse(await readFile(DATA_FILE, "utf8"));
}

// The generated handlers do read -> change -> write on the whole file. Two
// requests at the same moment could both read the old list and one write would
// be lost (two patients with the same token number). Running writes one after
// another, through this queue, prevents that.
let queue = Promise.resolve();

export function exclusive(task) {
  const run = queue.then(task, task);
  queue = run.catch(() => {});
  return run;
}
