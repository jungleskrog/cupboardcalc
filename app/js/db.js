// The device database: IndexedDB "cupboardcalc" (docs/08). Only names starting "cupboardcalc" are ever opened (D16):
// other apps (Tsundoku Tracker's "antilibrary") share this browser origin.
//   meta      — per-device settings and state, { k, v } (device name, Drive token: never synced)
//   events    — the event log, keyPath id (synced)
//   snapshots — copies of the log before risky changes, the last 10
//   secrets   — the API key from Stage 2 (never synced, never exported)
// Migrations are additive and numbered; a shipped one is never edited (docs/08 §4).

export const DB_NAME = "cupboardcalc";
const KEEP_SNAPSHOTS = 10;

const MIGRATIONS = [
  // 1: initial stores
  db => {
    db.createObjectStore("meta", { keyPath: "k" });
    const ev = db.createObjectStore("events", { keyPath: "id" });
    ev.createIndex("at", "at");
    db.createObjectStore("snapshots", { keyPath: "id" });
    db.createObjectStore("secrets", { keyPath: "k" });
  },
];

const req2p = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const done = tx => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });

export async function openDb(name = DB_NAME) {
  if (!/^cupboardcalc(-|$)/.test(name)) throw new Error(`CupboardCalc only opens its own databases (asked for "${name}").`);
  const r = indexedDB.open(name, MIGRATIONS.length);
  r.onupgradeneeded = e => { for (let v = e.oldVersion; v < MIGRATIONS.length; v++) MIGRATIONS[v](r.result, r.transaction); };
  return req2p(r);
}

export function makeStore(db) {
  const store = (name, mode = "readonly") => db.transaction(name, mode).objectStore(name);
  return {
    async getMeta(k, fallback = null) { const row = await req2p(store("meta").get(k)); return row ? row.v : fallback; },
    async setMeta(k, v) { const tx = db.transaction("meta", "readwrite"); tx.objectStore("meta").put({ k, v }); await done(tx); },
    async getSecret(k) { const row = await req2p(store("secrets").get(k)); return row ? row.v : null; },
    async setSecret(k, v) { const tx = db.transaction("secrets", "readwrite"); v == null ? tx.objectStore("secrets").delete(k) : tx.objectStore("secrets").put({ k, v }); await done(tx); },
    async allEvents() { return req2p(store("events").index("at").getAll()); },
    /** Adds events not already present. Events are never overwritten. */
    async addEvents(list) {
      const tx = db.transaction("events", "readwrite");
      const os = tx.objectStore("events");
      for (const e of list) os.add(e).onerror = ev => { ev.preventDefault(); ev.stopPropagation(); }; // already there: keep the original
      await done(tx);
    },
    async snapshot(reason, now = Date.now()) {
      const events = await this.allEvents();
      const tx = db.transaction("snapshots", "readwrite");
      const os = tx.objectStore("snapshots");
      os.put({ id: new Date(now).toISOString(), reason, count: events.length, events });
      await done(tx);
      const keys = await req2p(store("snapshots").getAllKeys());
      if (keys.length > KEEP_SNAPSHOTS) {
        const t2 = db.transaction("snapshots", "readwrite");
        for (const k of keys.sort().slice(0, keys.length - KEEP_SNAPSHOTS)) t2.objectStore("snapshots").delete(k);
        await done(t2);
      }
    },
    /** A snapshot unless one was taken in the last hour (sync merges are frequent and only ever add). */
    async maybeSnapshot(reason, now = Date.now()) {
      const keys = await req2p(store("snapshots").getAllKeys());
      const last = keys.sort().at(-1);
      if (!last || now - Date.parse(last) > 3600e3) await this.snapshot(reason, now);
    },
    async snapshots() { return (await req2p(store("snapshots").getAll())).map(({ id, reason, count }) => ({ id, reason, count })).reverse(); },
  };
}
