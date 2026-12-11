// The cooking map (docs/18 §1) must stay sound as it grows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { notVegetarian } from "../app/js/checks.js";
import { CUISINES } from "../app/js/cook.js";

const entries = readdirSync("app/map").filter(f => f.endsWith(".json")).flatMap(f => JSON.parse(readFileSync(`app/map/${f}`, "utf8")));
const ids = new Map(entries.map(e => [e.id, e]));

test("ids are unique, permanent-looking and match their kind", () => {
  assert.equal(ids.size, entries.length, "duplicate id");
  for (const e of entries) {
    assert.match(e.id, /^(principle|technique|base|template|ratio)\.[a-z0-9-]+$/, e.id);
    assert.equal(e.id.split(".")[0], e.kind, e.id);
  }
});

test("every entry has a name, a summary and at least one card", () => {
  for (const e of entries) {
    assert.ok(e.name && e.summary && e.summary.length > 40, e.id);
    assert.ok(Array.isArray(e.cards) && e.cards.length >= 1 && e.cards.every(c => c.q && c.a), e.id);
  }
});

test("'needs' point at real entries and never go round in a loop", () => {
  for (const e of entries) for (const n of e.needs) assert.ok(ids.has(n), `${e.id} needs missing ${n}`);
  const state = new Map();
  const visit = id => { if (state.get(id) === 2) return; assert.notEqual(state.get(id), 1, `loop at ${id}`); state.set(id, 1); ids.get(id).needs.forEach(visit); state.set(id, 2); };
  entries.forEach(e => visit(e.id));
});

test("templates have slots; cuisines are ones CupboardCalc knows", () => {
  for (const e of entries) {
    if (e.kind === "template") assert.ok(e.slots?.length >= 3, e.id);
    for (const c of e.cuisines || []) assert.ok(CUISINES.includes(c), `${e.id}: ${c}`);
  }
});

test("everything on the map is vegetarian (by CupboardCalc's own check)", () => {
  for (const e of entries) {
    const text = [e.name, e.summary, e.taste, ...e.cards.flatMap(c => [c.q, c.a])].join(" ");
    // These two entries exist to warn about fish in shop pastes and standard dashi; nothing else may mention it.
    if (["base.curry-paste", "base.japanese"].includes(e.id)) { assert.match(text, /vegetarian/i, e.id); continue; }
    assert.deepEqual(notVegetarian(text), [], e.id);
  }
});
