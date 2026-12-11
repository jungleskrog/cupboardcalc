import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePhrase as parseFull, parseQuick } from "../app/js/quickadd.js";
const parsePhrase = t => { const r = parseFull(t); return r && { name: r.name, n: r.n }; };   // name and count only (places and amounts are tested below)

test("numbers, words, dozens, containers and weights", () => {
  assert.deepEqual(parsePhrase("2 aubergines"), { name: "aubergines", n: 2 });
  assert.deepEqual(parsePhrase("three leeks"), { name: "leeks", n: 3 });
  assert.deepEqual(parsePhrase("half a dozen eggs"), { name: "eggs", n: 6 });
  assert.deepEqual(parsePhrase("a dozen eggs"), { name: "eggs", n: 12 });
  assert.deepEqual(parsePhrase("2 tins of chickpeas"), { name: "chickpeas", n: 2 });
  assert.deepEqual(parsePhrase("500g rice"), { name: "rice", n: null });
  assert.deepEqual(parsePhrase("1 kg of basmati rice"), { name: "basmati rice", n: null });
  assert.deepEqual(parsePhrase("feta"), { name: "feta", n: null });
  assert.deepEqual(parsePhrase("a feta"), { name: "feta", n: null });
  assert.deepEqual(parsePhrase("yoghurt x2"), { name: "yoghurt", n: 2 });
  assert.equal(parsePhrase("  "), null);
});

test("a line splits into items and matches known products", () => {
  const products = new Map([["p-feta", { id: "p-feta", name: "Feta", amount: "level", location: "fridge" }]]);
  const items = parseQuick("2 aubergines, feta and 3 lemons", products);
  assert.deepEqual(items.map(i => [i.name, i.n, i.known]), [["Aubergines", 2, false], ["Feta", null, true], ["Lemons", 3, false]]);
  assert.equal(items[1].location, "fridge");
  assert.equal(items[0].amount, "count");
});

test("'and' inside a name is kept", () => {
  assert.deepEqual(parseQuick("salt and vinegar crisps").map(i => i.name), ["salt and vinegar crisps"]);
});

import { guessLocation } from "../app/js/quickadd.js";
test("first guesses at where things live", () => {
  assert.equal(guessLocation("frozen peas"), "freezer");
  assert.equal(guessLocation("Feta"), "fridge");
  assert.equal(guessLocation("sourdough"), "side");
  assert.equal(guessLocation("chickpeas"), "cupboard");
  assert.equal(guessLocation("aubergines"), "cupboard");
});

import { checkTidy } from "../app/js/quickadd.js";
test("details in the line: where it lives and how much", () => {
  const parsePhrase = parseFull;
  assert.deepEqual(parsePhrase("frozen peas"), { name: "peas", n: null, level: null, location: "freezer" });
  assert.deepEqual(parsePhrase("half a bag of spinach"), { name: "spinach", n: null, level: "some", location: null });
  assert.deepEqual(parsePhrase("a bit of feta"), { name: "feta", n: null, level: "some", location: null });
  assert.deepEqual(parsePhrase("nearly out of rice"), { name: "rice", n: null, level: "low", location: null });
  assert.deepEqual(parsePhrase("3 tins of tomatoes in the cupboard"), { name: "tomatoes", n: 3, level: null, location: "cupboard" });
});
test("Haiku's tidy-up is checked: matches only real items, sane numbers, known items keep their own settings", () => {
  const products = new Map([["p-feta", { id: "p-feta", name: "Feta", amount: "level", location: "fridge", always: false }]]);
  const items = checkTidy({ items: [
    { name: "Spinach", match_id: "", kind: "level", count: 0, level: "some", location: "fridge", always: false },
    { name: "Feta", match_id: "p-feta", kind: "count", count: 4, level: "full", location: "freezer", always: true },
    { name: "Chickpeas", match_id: "p-ghost", kind: "count", count: 500, level: "full", location: "cupboard", always: false },
    { name: "Garam masala", match_id: "", kind: "level", count: 0, level: "full", location: "cupboard", always: true } ] }, products);
  assert.deepEqual(items.map(i => [i.name, i.amount, i.n, i.level, i.location, i.known, i.always]), [
    ["Spinach", "level", null, "some", "fridge", false, false], ["Feta", "level", null, "full", "fridge", true, false],
    ["Chickpeas", "count", 99, null, "cupboard", false, false], ["Garam masala", "level", null, "full", "cupboard", false, true]]);
});

import { foodFor, suggest, countWords, FOODS } from "../app/js/foods.js";
test("the food list: lookups in any form, suggestions, and count words", () => {
  assert.ok(FOODS.length > 140);
  assert.equal(foodFor("chickpeas").unit, "tins"); assert.equal(foodFor("Banana").unit, "bananas"); assert.equal(foodFor("spinach").unit, null);
  assert.equal(foodFor("ground cumin").always, true);
  const sug = suggest("chi").map(f => f.name);
  assert.equal(sug[0], "Chickpeas"); assert.ok(sug.includes("Chillies")); assert.ok(sug.indexOf("Kimchi") > sug.indexOf("Chives"), "starts-with before contains");
  assert.equal(countWords(3, "tins"), "3 tins"); assert.equal(countWords(1, "tins"), "1 tin"); assert.equal(countWords(1, "loaves"), "1 loaf"); assert.equal(countWords(4, null), "4");
});
test("new items take the list's defaults: count word, place, basics", () => {
  const [a, b, c] = parseQuick("bananas, chickpeas, cumin seeds");
  assert.deepEqual([a.amount, a.unit, a.location, a.n], ["count", "bananas", "side", 1]);
  assert.deepEqual([b.unit, b.location], ["tins", "cupboard"]);
  assert.equal(c.always, true);
});

import { closeMatch } from "../app/js/quickadd.js";
test("your own items come first in suggestions; near-miss spellings match what you have, different foods don't", () => {
  const own = [{ id: "p-spinach", name: "Spinach", amount: "level", location: "fridge" }, { id: "p-chickpea-flour", name: "Chickpea flour", amount: "level", location: "cupboard" }];
  const sug = suggest("chi", own).map(f => [f.name, !!f.mine]);
  assert.deepEqual(sug[0], ["Chickpea flour", true]);
  assert.ok(sug.some(([n, m]) => n === "Chickpeas" && !m));
  const products = new Map(own.map(p => [p.id, p]));
  assert.equal(closeMatch("spinnach", products)?.id, "p-spinach");
  assert.equal(closeMatch("Spinach!", products)?.id, "p-spinach");
  assert.equal(closeMatch("squash", products), null);
  const peas = new Map([["p-pea", { id: "p-pea", name: "Peas", amount: "level", location: "freezer" }]]);
  assert.equal(closeMatch("pears", peas), null, "pears are not peas");
  assert.equal(parseQuick("spinnach", products)[0].known, true);
});
