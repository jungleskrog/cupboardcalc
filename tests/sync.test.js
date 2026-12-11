import { test } from "node:test";
import assert from "node:assert/strict";
import { syncOnce, Conflict } from "../app/js/sync.js";
import { makeEvent, toArchive } from "../app/js/events.js";

/** A pretend Drive file with versions. */
function fakeStore(initial = null) {
  const s = { file: initial ? { archive: initial, rev: "1" } : null, uploads: 0, clashBefore: 0 };
  s.download = async () => (s.file ? structuredClone(s.file) : null);
  s.upload = async (archive, rev) => {
    if (s.clashBefore > 0) { s.clashBefore--; s.file = { archive: toArchive([...(s.file?.archive.events || []), makeEvent("note.add", { text: "other" })]), rev: String(+(s.file?.rev || 0) + 1) }; throw new Conflict("clash"); }
    if ((s.file?.rev || null) !== rev) throw new Conflict("changed");
    s.uploads++; s.file = { archive, rev: String(+(rev || 0) + 1) }; return { rev: s.file.rev };
  };
  return s;
}
function device(events = []) {
  const d = { events: [...events] };
  d.local = async () => d.events;
  d.accept = async fresh => { d.events.push(...fresh); };
  return d;
}

test("first sync creates the file", async () => {
  const st = fakeStore(), d = device([makeEvent("note.add", { text: "a" })]);
  const r = await syncOnce({ store: st, local: d.local, accept: d.accept });
  assert.equal(r.pushed, true); assert.equal(st.file.archive.events.length, 1);
});

test("two devices end with the same events", async () => {
  const st = fakeStore();
  const phone = device([makeEvent("note.add", { text: "phone" })]), mac = device([makeEvent("note.add", { text: "mac" })]);
  await syncOnce({ store: st, local: phone.local, accept: phone.accept });
  await syncOnce({ store: st, local: mac.local, accept: mac.accept });
  await syncOnce({ store: st, local: phone.local, accept: phone.accept });
  const ids = d => d.events.map(e => e.id).sort().join();
  assert.equal(ids(phone), ids(mac));
  assert.equal(st.file.archive.events.length, 2);
});

test("nothing is uploaded when the cloud already has everything", async () => {
  const e = makeEvent("note.add", { text: "a" });
  const st = fakeStore(toArchive([e])), d = device([e]);
  const r = await syncOnce({ store: st, local: d.local, accept: d.accept });
  assert.equal(r.pushed, false); assert.equal(st.uploads, 0);
});

test("a clash starts the round again and keeps both devices' changes", async () => {
  const st = fakeStore(toArchive([])); st.clashBefore = 1;
  const d = device([makeEvent("note.add", { text: "mine" })]);
  await syncOnce({ store: st, local: d.local, accept: d.accept });
  const texts = st.file.archive.events.map(e => e.text).sort();
  assert.deepEqual(texts, ["mine", "other"]);
  assert.ok(d.events.some(e => e.text === "other"));
});

test("three clashes in a row give up with the error", async () => {
  const st = fakeStore(toArchive([])); st.clashBefore = 5;
  const d = device([makeEvent("note.add", { text: "mine" })]);
  await assert.rejects(syncOnce({ store: st, local: d.local, accept: d.accept }), Conflict);
});

test("a file that isn't CupboardCalc's is refused, not merged", async () => {
  const st = fakeStore({ format: "antilibrary", events: [] }), d = device([]);
  await assert.rejects(syncOnce({ store: st, local: d.local, accept: d.accept }), /not an CupboardCalc archive/);
});
