import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as N from "../app/js/notebook.js";
import * as L from "../app/js/learn.js";
import * as K from "../app/js/kitchen.js";
import { notVegetarian, checkRecipe } from "../app/js/checks.js";
import { makeEvent } from "../app/js/events.js";
import { recipeRequest, stockContext } from "../app/js/cook.js";

const map = L.indexMap(L.MAP_FILES.flatMap(f => JSON.parse(readFileSync(`app/map/${f}.json`, "utf8"))));
let t = Date.UTC(2026, 11, 12, 12);
const ev = (type, data) => makeEvent(type, data, { now: (t += 1000) });

test("moves are checked: real kinds, real map ids, vegetarian only", () => {
  const c = N.checkMoves({ title: "Her lasagna", moves: [
    { kind: "rule", text: "Always finish beans with something sharp.", applies_to: "beans", map_id: "principle.acid-brightens" },
    { kind: "swap", text: "Ricotta and lemon instead of béchamel.", applies_to: "lasagna", map_id: "template.lasagna" },
    { kind: "rule", text: "Use anchovies in the sauce.", applies_to: "sauce", map_id: null },
    { kind: "nonsense", text: "x", applies_to: "", map_id: null },
    { kind: "technique", text: "Salt the pasta water like the sea.", applies_to: "pasta", map_id: "principle.invented" } ] }, map, notVegetarian);
  assert.equal(c.moves.length, 3);
  assert.equal(c.moves[2].map_id, null);
  assert.equal(c.title, "Her lasagna");
});

test("the notebook: her name, what was added, moves kept; undoing a source's move removes it", () => {
  const name = ev("notebook.name", { name: "Sam" });
  const add = ev("notebook.add", { title: "Her lasagna", text: "..." });
  const m1 = ev("friend.move", { source: add.id, kind: "swap", text: "Ricotta and lemon instead of béchamel.", applies_to: "lasagna", map_id: "template.lasagna" });
  const m2 = ev("friend.move", { source: add.id, kind: "rule", text: "Rest it 10 minutes.", applies_to: "lasagna", map_id: null });
  let nb = N.notebook([name, add, m1, m2]);
  assert.equal(nb.label, "Sam's"); assert.equal(nb.sources[0].moves.length, 2); assert.equal(nb.moves.length, 2);
  const u = ev("undo", { target: m2.id });
  nb = N.notebook([name, add, m1, m2, u], K.undoneSet([name, add, m1, m2, u]));
  assert.equal(nb.moves.length, 1);
  assert.equal(N.notebook([]).label, "Your friend's");
  assert.deepEqual(N.moveLines(nb.moves), ["0. [swap, lasagna] Ricotta and lemon instead of béchamel."]);
});

test("recipes can follow her moves: the step carries a copy of the move, and a bad number is ignored", () => {
  const state = K.reduce([K.newProduct({ name: "Eggs", location: "fridge", amount: "count" }), K.addStock("home", "p-egg", 6)].map(([a, b]) => ev(a, b)));
  const friend = [{ kind: "rule", text: "Take eggs off before they look done." }];
  const r = { title: "Eggs", cuisine: "French", people: 1, nights: 1, total_minutes: 0, storage: null, lesson: { name: "x", why: "x", map_id: "principle.carryover" }, map_ids: [], slots: [],
    ingredients: [{ product_id: "p-egg", name: "Eggs", amount: "2", use: { count: 2, share: null }, to_buy: false }, { product_id: null, name: "Water", amount: "1 l", use: { count: null, share: null }, to_buy: false }],
    steps: [{ id: "s1", text: "Scramble the eggs in a frying pan on a low flame.", minutes: 4, kind: "active", after: [], timer: null, cue: null, why: null, map_id: null, taste: { do: "Salt", notice: "x", options: ["a", "b", "c"], answer: 0 }, predict: null, friend: 0 },
      { id: "s2", text: "Serve.", minutes: 1, kind: "active", after: ["s1"], timer: null, cue: null, why: null, map_id: null, taste: null, predict: null, friend: 5 }] };
  const c = checkRecipe(r, { state, place: "home", opts: { people: 1, nights: 1 }, kit: K.DEFAULT_KIT, map, friend });
  assert.deepEqual(c.problems, []);
  assert.deepEqual(c.recipe.steps[0].friend, { text: "Take eggs off before they look done.", kind: "rule" });
  assert.equal(c.recipe.steps[1].friend, null);
  const rr = recipeRequest({ idea: { title: "x", cuisine: "French", one_line: "y" }, stock: stockContext(state, "home"), kit: K.DEFAULT_KIT, opts: { people: 1, nights: 1 }, friend: N.moveLines(friend) });
  assert.match(rr.text, /0\. \[rule\] Take eggs off/);
});

test("a pasted recipe is kept whole alongside its moves; removing the entry removes its moves too", () => {
  const raw = { title: "Pita chips", moves: [{ kind: "technique", text: "Air fry pita triangles 5 minutes.", applies_to: "pita", map_id: null }],
    recipe: { is_recipe: true, name: "Air-fryer pita chips", serves: "2", ingredients: ["2 pitas", "1 tbsp oil", "paprika"], steps: ["Cut into triangles.", "Toss in oil and paprika.", "Air fry 5 min."] } };
  const got = N.checkMoves(raw, null, notVegetarian);
  assert.equal(got.recipe.name, "Air-fryer pita chips"); assert.equal(got.recipe.steps.length, 3);
  assert.equal(N.checkMoves({ ...raw, recipe: { is_recipe: false, name: "", serves: "", ingredients: [], steps: [] } }, null, notVegetarian).recipe, null);
  assert.deepEqual(N.checkHerRecipe({ is_recipe: true, name: "Carbonara", serves: "", ingredients: ["pancetta", "eggs"], steps: ["Fry the pancetta."] }, notVegetarian).warnings.length > 0, true);
  const events = [{ id: "a", type: "notebook.add", title: "Pita chips", text: "...", recipe: got.recipe, at: "1" }, { id: "m", type: "friend.move", source: "a", kind: "rule", text: "x", at: "2" }];
  const nb = N.notebook(events);
  assert.equal(nb.recipes.length, 1); assert.equal(nb.moves.length, 1);
  const gone = N.notebook(events, new Set(["a"]));
  assert.equal(gone.sources.length, 0); assert.equal(gone.moves.length, 0, "its moves go with it");
  assert.match(N.herText(got.recipe, "Sam's"), /Follow it faithfully[\s\S]*2\. Toss in oil and paprika/);
});
