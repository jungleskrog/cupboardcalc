import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEvent } from "../app/js/events.js";
import * as K from "../app/js/kitchen.js";
import * as U from "../app/js/upkeep.js";
import { rotation } from "../app/js/cook.js";
import { journal } from "../app/js/finish.js";

let t = Date.UTC(2026, 11, 11, 19);
const ev = ([type, data]) => makeEvent(type, data, { now: (t += 1000) });
function kitchen() {
  return [K.newProduct({ name: "Mushrooms", location: "fridge" }), K.newProduct({ name: "Eggs", location: "fridge", amount: "count" }), K.newProduct({ name: "Feta", location: "fridge" }),
    K.newProduct({ name: "Pasta" }), K.newProduct({ name: "Salt", always: true }),
    K.addStock("home", "p-mushroom"), K.addStock("home", "p-egg", 6), K.addStock("home", "p-feta"), K.addStock("home", "p-pasta"), K.addStock("home", "p-salt")].map(ev);
}

test("I cooked…: the proposal is checked; amounts only go down, unknown items are dropped, no-ops removed", () => {
  const state = K.reduce(kitchen());
  const c = U.checkCooked({ title: "Mushroom pasta", cuisine: "Italian", changes: [
    { product_id: "p-mushroom", count: null, level: "out", sure: true },
    { product_id: "p-egg", count: 4, level: null, sure: true },
    { product_id: "p-feta", count: null, level: "low", sure: false },
    { product_id: "p-pasta", count: null, level: "full", sure: true },
    { product_id: "p-egg", count: 9, level: null, sure: true },
    { product_id: "p-ghost", count: 1, level: null, sure: true } ] }, state, "home");
  assert.deepEqual(c.rows.map(r => [r.name, r.to, r.sure]), [["Mushrooms", "out", true], ["Eggs", 4, true], ["Feta", "low", false]]);
});

test("I cooked…: the kept changes and the meal become events; the meal counts for the rotation", () => {
  const events = kitchen(), state = K.reduce(events);
  const { rows, title, cuisine } = U.checkCooked({ title: "Mushroom pasta", cuisine: "Italian", changes: [{ product_id: "p-mushroom", count: null, level: "out", sure: true }, { product_id: "p-egg", count: 4, level: null, sure: true }] }, state, "home");
  rows[1].keep = false;
  const list = U.cookedEvents({ rows, title, cuisine, text: "pasta with the mushrooms and two eggs", place: "home" }).map(ev);
  assert.deepEqual(list.map(e => e.type), ["stock.set", "meal.logged"]);
  const all = [...events, ...list];
  const s2 = K.reduce(all);
  assert.equal(s2.stock.get("home").get("p-mushroom").level, "out");
  assert.equal(s2.stock.get("home").get("p-egg").count, 6);
  assert.equal(rotation(["Italian", "Thai"], all)[0].cuisine, "Thai");
  const j = journal(all);
  assert.equal(j.meals[0].title, "Mushroom pasta"); assert.equal(j.meals[0].logged, true); assert.equal(j.meals[0].note, "pasta with the mushrooms and two eggs");
});

test("by hand: every item in the kitchen, unchanged until changed; always-there items left out", () => {
  const rows = U.handRows(K.reduce(kitchen()), "home");
  assert.deepEqual(rows.map(r => r.name), ["Eggs", "Feta", "Mushrooms", "Pasta"]);
  assert.ok(rows.every(r => r.to === r.from));
});

test("shopping list: low and out items, run-out basics, things added; ticked items hide until stock changes again", () => {
  const events = [...kitchen(), ev(K.setLevel("home", "p-feta", "low")), ev(K.setLevel("home", "p-mushroom", "out")), ev(K.setLevel("home", "p-salt", "out")),
    ev(["shop.add", { name: "Sumac", from: "Za'atar flatbreads" }])];
  let s = K.reduce(events);
  let list = U.shoppingList(s, events, "home");
  assert.deepEqual(list.map(i => [i.name, i.why]), [["Salt", "ran out"], ["Mushrooms", "out"], ["Feta", "low"], ["Sumac", "for Za'atar flatbreads"]]);
  events.push(ev(["shop.done", { key: "p:p-feta" }]), ev(["shop.done", { key: list[3].key }]));
  s = K.reduce(events);
  assert.deepEqual(U.shoppingList(s, events, "home").map(i => i.name), ["Salt", "Mushrooms"]);
  events.push(ev(K.setLevel("home", "p-feta", "some")), ev(K.setLevel("home", "p-feta", "low")));
  assert.ok(U.shoppingList(K.reduce(events), events, "home").some(i => i.name === "Feta"));
});

test("inspire me: suggestions that aren't vegetarian, or that the cook already has, are dropped", () => {
  const state = K.reduce(kitchen());
  const ok = U.checkInspire({ ideas: [{ ingredient: "Anchovy paste", why: "x", meals: ["y"] }, { ingredient: "Feta", why: "x", meals: [] },
    { ingredient: "Black garlic", why: "Sweet, deep umami.", meals: ["Black garlic mushroom pasta", "Eggs with black garlic butter"] }] }, state);
  assert.deepEqual(ok.map(i => i.ingredient), ["Black garlic"]);
});

test("everyday items that are probably low join the shopping list and the check before shopping", () => {
  const day = 864e5, T = Date.parse("2026-12-01T08:00:00Z");
  const mk = (type, data, at) => ({ ...data, id: `s${at}-${type}`, type, at: new Date(at).toISOString(), device: "t" });
  const events = [mk(...K.newProduct({ name: "Bread", location: "side", everyday: true }), T), mk(...K.addStock("home", "p-bread"), T),
    mk(...K.newProduct({ name: "Rice" }), T + 1), mk(...K.addStock("home", "p-rice"), T + 1)];
  const s = K.reduce(events);
  assert.deepEqual(U.shoppingList(s, events, "home", T + day).map(i => i.name), []);
  assert.deepEqual(U.shoppingList(s, events, "home", T + 4.8 * day).map(i => [i.name, i.why]), [["Bread", "probably run out"]]);
  assert.deepEqual(U.shopCheckRows(s, "home", T + 3.5 * day).map(r => [r.name, r.level, r.estimated]), [["Bread", "low", true]]);
  assert.deepEqual(U.splitSure([{ sure: true, id: 1 }, { sure: false, id: 2 }]).unsure.map(r => r.id), [2]);
});
