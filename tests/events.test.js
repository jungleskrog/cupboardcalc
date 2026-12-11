import { test } from "node:test";
import assert from "node:assert/strict";
import { newId, makeEvent, mergeEvents, containsAll, toArchive, readArchive, notesFrom } from "../app/js/events.js";

test("ids sort by time and are unique", () => {
  const a = newId(1000), b = newId(2000);
  assert.ok(a < b);
  const many = new Set(Array.from({ length: 2000 }, () => newId(5)));
  assert.equal(many.size, 2000);
});

test("an event carries id, type, time and device", () => {
  const e = makeEvent("note.add", { text: "feta" }, { device: "Mac", now: Date.UTC(2026, 11, 9) });  // first test: the clock hasn't run ahead yet
  assert.equal(e.type, "note.add"); assert.equal(e.text, "feta"); assert.equal(e.device, "Mac");
  assert.equal(e.at, "2026-12-09T00:00:00.000Z");
  assert.throws(() => makeEvent(""));
});

test("data fields cannot overwrite id, type or time", () => {
  const e = makeEvent("note.add", { id: "evil", type: "x", at: "y" }, { now: 0 });
  assert.notEqual(e.id, "evil"); assert.equal(e.type, "note.add"); assert.match(e.at, /^\d{4}-\d\d-\d\dT/);
});

test("merging is a union by id, in time order, and never loses an event", () => {
  const x = makeEvent("note.add", { text: "a" }, { now: 1 }), y = makeEvent("note.add", { text: "b" }, { now: 2 }), z = makeEvent("note.add", { text: "c" }, { now: 3 });
  const m = mergeEvents([z, x], [y, x]);
  assert.deepEqual(m.map(e => e.text), ["a", "b", "c"]);
  assert.ok(containsAll(m, [x, y, z]));
  assert.deepEqual(mergeEvents(m, m), m);
});

test("archives are checked before they are read", () => {
  const ar = toArchive([makeEvent("note.add", { text: "a" })]);
  assert.equal(readArchive(ar), ar);
  assert.throws(() => readArchive({ format: "antilibrary", events: [] }), /not an CupboardCalc archive/);
  assert.throws(() => readArchive({ ...ar, schemaVersion: 99 }), /newer CupboardCalc/);
  assert.throws(() => readArchive({ ...ar, events: [{ id: 1 }] }), /damaged/);
});

test("the sync-test notes list follows add and remove", () => {
  const a = makeEvent("note.add", { text: "a" }, { now: 1 }), b = makeEvent("note.add", { text: "b" }, { now: 2 });
  const r = makeEvent("note.remove", { target: a.id }, { now: 3 });
  assert.deepEqual(notesFrom([a, b, r]).map(n => n.text), ["b"]);
});

test("events made in the same millisecond keep the order they were made in", () => {
  const list = Array.from({ length: 50 }, (_, i) => makeEvent("x", { i }, { now: 5_000_000 }));
  const sorted = mergeEvents(list.slice().reverse(), []);
  assert.deepEqual(sorted.map(e => e.i), list.map(e => e.i));
});

test("a clock that steps backwards never puts a new event before an older one", () => {
  const a = makeEvent("x", {}, { now: 9_000_000_000_000 }), b = makeEvent("x", {}, { now: 8_000_000_000_000 });
  assert.ok(b.at >= a.at && b.id > a.id);
});
