// Plain numbers, as on paper clinic tokens. (Atkinson draws a slashed zero,
// so padded "002" looked busy on the display.)
export const token = (n) => String(n);

export const time = (iso) => iso
  ? new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })
  : "";

export const mobile = (m) => m ? `${m.slice(0, 5)} ${m.slice(5)}` : "";

export const longDate = (d = new Date()) =>
  d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });

export function minutesSince(iso, now = Date.now()) {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  return m < 1 ? "just now" : `${m} min`;
}

/** Whole minutes between two times (ISO strings, Dates or ms). */
export function minutesBetween(from, to = Date.now()) {
  return Math.max(0, Math.floor((new Date(to).getTime() - new Date(from).getTime()) / 60000));
}
