// The event log: everything CupboardCalc stores is an event, appended and never edited (docs/08).
// Pure functions only (no browser APIs), so they run under Node's test runner too.

export const FORMAT = "cupboardcalc";
export const SCHEMA_VERSION = 1;

/**
 * A sortable, unique id: time, then a counter (so events made in the same millisecond on this device keep the
 * order they were made in: a product is always before the stock that uses it), then randomness (so two devices
 * never clash).
 */
let lastMs = -1, seq = 0;
export function newId(now = Date.now(), rand = () => Math.random()) {
  if (now <= lastMs) seq++; else { lastMs = now; seq = 0; }
  const r = Array.from({ length: 6 }, () => "0123456789abcdefghijklmnopqrstuvwxyz"[Math.floor(rand() * 36)]).join("");
  return `${Math.max(now, lastMs).toString(36).padStart(9, "0")}-${seq.toString(36).padStart(4, "0")}-${r}`;
}

/** A new event. `data` holds the type's own fields; id, type, at and device are added here. */
export function makeEvent(type, data = {}, { device = "unknown", now = Date.now(), rand } = {}) {
  if (!type || typeof type !== "string") throw new Error("An event needs a type.");
  const id = newId(now, rand);
  return { ...data, id, type, at: new Date(Math.max(now, lastMs)).toISOString(), device };
}

const byTimeThenId = (a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Union of two logs by id, in time order. Events never change, so the same id is the same event. */
export function mergeEvents(a = [], b = []) {
  const seen = new Map();
  for (const e of a) seen.set(e.id, e);
  for (const e of b) if (!seen.has(e.id)) seen.set(e.id, e);
  return [...seen.values()].sort(byTimeThenId);
}

/** True if every event in `b` is already in `a`. */
export function containsAll(a = [], b = []) {
  const ids = new Set(a.map(e => e.id));
  return b.every(e => ids.has(e.id));
}

/** The file that is synced and exported. Per-device things (the API key, the Drive token) never go in it. */
export function toArchive(events, now = Date.now()) {
  return { format: FORMAT, schemaVersion: SCHEMA_VERSION, exportedAt: new Date(now).toISOString(), events };
}

/** Checks a file is an CupboardCalc archive this version can read; returns it. */
export function readArchive(x) {
  if (!x || typeof x !== "object" || x.format !== FORMAT || !Array.isArray(x.events)) throw new Error("That file is not an CupboardCalc archive.");
  if ((x.schemaVersion || 0) > SCHEMA_VERSION) throw new Error("That file comes from a newer CupboardCalc. Update the app on this device first.");
  for (const e of x.events) if (!e || typeof e.id !== "string" || typeof e.type !== "string" || typeof e.at !== "string") throw new Error("That archive has a damaged event.");
  return x;
}

/** Stage 1a sync test: the notes list, worked out from note.add / note.remove events. */
export function notesFrom(events) {
  const removed = new Set(events.filter(e => e.type === "note.remove").map(e => e.target));
  return events.filter(e => e.type === "note.add" && !removed.has(e.id)).map(e => ({ id: e.id, text: e.text, at: e.at, device: e.device })).reverse();
}
