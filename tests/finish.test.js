import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEvent } from "../app/js/events.js";
import * as K from "../app/js/kitchen.js";
import * as F from "../app/js/finish.js";
import { rotation } from "../app/js/cook.js";

let t = Date.UTC(2026, 11, 11, 18);
const ev = ([type, data]) => makeEvent(type, data, { now: (t += 1000) });
function setup() {
  const list = [K.newProduct({ name: "Feta", location: "fridge" }), K.newProduct({ name: "Aubergine", amount: "count" }), K.newProduct({ name: "Olive oil", always: true }),
    K.newProduct({ name: "Spinach", location: "fridge" }),
    K.addStock("home", "p-feta"), K.addStock("home", "p-aubergine", 2), K.addStock("home", "p-olive-oil"), K.addStock("home", "p-spinach"), K.setLevel("home", "p-spinach", "some")].map(ev);
  return list;
}
const recipe = (nights = 1) => ({ title: "Feta and aubergine traybake", cuisine: "Greek", people: 1, nights, lesson: { name: "Browning is flavour" }, storage: nights > 1 ? { where: "fridge", days: 3, reheat: "Oven, 15 min" } : null,
  ingredients: [
    { product_id: "p-aubergine", name: "Aubergine", amount: "1", use: { count: 1, share: null }, to_buy: false },
    { product_id: "p-feta", name: "Feta", amount: "half", use: { count: null, share: "half" }, to_buy: false },
    { product_id: "p-spinach", name: "Spinach", amount: "the rest", use: { count: null, share: "most" }, to_buy: false },
    { product_id: "p-olive-oil", name: "Olive oil", amount: "2 tbsp", use: { count: null, share: "a little" }, to_buy: false },
    { product_id: null, name: "Pomegranate", amount: "1", use: { count: null, share: null }, to_buy: true } ], steps: [] });

test("levels after using a share", () => {
  assert.equal(F.levelAfter("full", "half"), "some");
  assert.equal(F.levelAfter("some", "half"), "low");
  assert.equal(F.levelAfter("full", "all"), "out");
  assert.equal(F.levelAfter("full", "most"), "low");
  assert.equal(F.levelAfter("low", "most"), "out");
  assert.equal(F.levelAfter("some", "a little"), "some");
});

test("what was used is pre-filled from the recipe; always-there and to-buy items are left alone", () => {
  const state = K.reduce(setup());
  const rows = F.usedRows(recipe(), state, "home");
  assert.deepEqual(rows.map(r => [r.name, r.from, r.to]), [["Aubergine", 2, 1], ["Feta", "full", "some"], ["Spinach", "some", "low"]]);
});

test("finishing updates the kitchen, adds leftovers, and records the meal for the Journal and the rotation", () => {
  const events = setup();
  const state = K.reduce(events);
  const saved = ev(["recipe.saved", { recipe: recipe(3), place: "home" }]);
  const rows = F.usedRows(recipe(3), state, "home");
  rows[1].to = "low";    // the cook corrects: more feta went in
  const list = F.finishEvents({ recipe: recipe(3), recipeId: saved.id, place: "home", rows, rating: 4, note: "  a bit heavy ", leftovers: { portions: F.leftoverPortions(recipe(3)), freeze: false }, startedAt: t - 40 * 60e3, now: t });
  const all = [...events, saved, ...list.map(ev)];
  const s2 = K.reduce(all);
  const home = s2.stock.get("home");
  assert.equal(home.get("p-aubergine").count, 1);
  assert.equal(home.get("p-feta").level, "low");
  const left = K.productId("Leftovers: Feta and aubergine traybake");
  assert.equal(home.get(left).count, 2);
  assert.equal(s2.products.get(left).freshDays, 3);
  const meal = all.find(e => e.type === "meal.cooked");
  assert.equal(meal.rating, 4); assert.equal(meal.note, "a bit heavy"); assert.equal(meal.minutes, 40);
  const j = F.journal(all);
  assert.equal(j.meals.length, 1); assert.equal(j.meals[0].recipe.title, "Feta and aubergine traybake"); assert.equal(j.notYet.length, 0);
  assert.equal(rotation(["Greek", "Thai"], all)[0].cuisine, "Thai");
});

test("an unchanged row makes no event; undoing the meal takes it out of the Journal", () => {
  const events = setup(); const state = K.reduce(events);
  const rows = F.usedRows(recipe(), state, "home").map(r => ({ ...r, to: r.from }));
  const list = F.finishEvents({ recipe: recipe(), recipeId: null, place: "home", rows, rating: null, note: "", leftovers: null }).map(ev);
  assert.deepEqual(list.map(e => e.type), ["meal.cooked"]);
  const u = ev(K.undo(list[0].id));
  assert.equal(F.journal([...events, ...list, u], K.undoneSet([...events, ...list, u])).meals.length, 0);
});

test("cook again: each ingredient checked against today's kitchen", () => {
  const events = [...setup(), ev(K.setLevel("home", "p-feta", "out")), ev(K.setCount("home", "p-aubergine", 0))];
  const a = F.availability(recipe(), K.reduce(events), "home");
  assert.deepEqual(a.map(x => x.status), ["missing", "missing", "have", "have", "buy"]);
});

test("recipes written but not cooked are listed separately", () => {
  const events = [...setup(), ev(["recipe.saved", { recipe: { ...recipe(), title: "Something else" }, place: "home" }])];
  assert.deepEqual(F.journal(events).notYet.map(e => e.recipe.title), ["Something else"]);
});
