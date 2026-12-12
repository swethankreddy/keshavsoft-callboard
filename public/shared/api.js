// Small client for the generated CRUD API (/api/v1/appointments).

const BASE = "/api/v1/appointments";

async function request(method, path = "", body) {
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: body ? { "content-type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined
    });
  } catch {
    throw Object.assign(new Error("Can't reach the server. Check that it is running, then try again."), { field: null });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(new Error(data.error ?? `Request failed (${res.status}).`), { field: data.field ?? null, status: res.status });
  }
  return data;
}

export const appointments = {
  list: () => request("GET"),
  create: (input) => request("POST", "", input),
  update: (id, changes) => request("PUT", `/${encodeURIComponent(id)}`, changes),
  remove: (id) => request("DELETE", `/${encodeURIComponent(id)}`)
};

/** Same view the server sends over the socket, built from a plain list. */
export function snapshotFrom(rows, date = new Date().toLocaleDateString("en-CA")) {
  const list = rows.filter((r) => r.date === date).sort((a, b) => a.number - b.number);
  const byCall = list.filter((r) => r.calledAt).sort((a, b) => b.calledAt.localeCompare(a.calledAt));
  return { date, appointments: list, current: byCall.find((r) => r.status === "Called") ?? null, lastCalled: byCall[0] ?? null };
}
