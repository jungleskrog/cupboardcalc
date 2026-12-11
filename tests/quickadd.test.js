import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePhrase, parseQuick } from "../app/js/quickadd.js";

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
  assert.deepEqual(items.map(i => [i.name, i.n, i.known]), [["aubergines", 2, false], ["Feta", null, true], ["lemons", 3, false]]);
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
