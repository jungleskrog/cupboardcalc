import { test } from "node:test";
import assert from "node:assert/strict";
import * as R from "../app/js/receipt.js";
import * as K from "../app/js/kitchen.js";
import { makeEvent } from "../app/js/events.js";

const g = (o = {}) => ({ name: "Thing", kind: "food", location: "cupboard", counted: false, per_pack: 1, needs_veg_check: false, sure: true, ...o });
const reading = lines => ({ store: "ALDI", date: "2026-12-09", total: 23.41, unreadable: false, lines });

test("receipt keys ignore price, quantity, tax letter and spacing", () => {
  assert.equal(R.receiptKey("spcy  bean sprl 1.29 A"), "SPCY BEAN SPRL");
  assert.equal(R.receiptKey("2 x BUTTER BEANS"), "BUTTER BEANS");
  assert.equal(R.receiptKey("GREEK STYLE YOG £1.15"), "GREEK STYLE YOG");
});

test("the reply is checked: odd numbers clamped, blanks dropped, repeats merged, bad enums fixed", () => {
  const { receipt, dropped } = R.checkReading(reading([
    { printed: "FETA", qty: 1, weight_kg: null, price: 1.29, guess: g({ name: "Feta", location: "fridge" }) },
    { printed: "feta ", qty: 2, weight_kg: null, price: 2.58, guess: g({ name: "Feta" }) },
    { printed: " ", qty: 1, weight_kg: null, price: null, guess: g() },
    { printed: "EGGS 6PK", qty: 999, weight_kg: null, price: 1.0, guess: g({ counted: true, per_pack: 600, location: "garage", kind: "weird" }) },
  ]));
  assert.equal(receipt.lines.length, 2);
  assert.equal(receipt.lines[0].qty, 3);
  assert.equal(receipt.lines[1].qty, 50);
  assert.equal(receipt.lines[1].guess.perPack, 48);
  assert.equal(receipt.lines[1].guess.location, "cupboard");
  assert.equal(receipt.lines[1].guess.kind, "food");
  assert.equal(dropped.length, 1);
  assert.throws(() => R.checkReading({ nothing: true }));
});

test("bad dates and totals become null rather than wrong", () => {
  const { receipt } = R.checkReading({ store: "ALDI", date: "9th Dec", total: "lots", unreadable: false, lines: [] });
  assert.equal(receipt.date, null); assert.equal(receipt.total, null);
});

function setup() {
  let t = Date.UTC(2026, 11, 10);
  const ev = ([type, data]) => makeEvent(type, data, { now: (t += 1000) });
  const events = [ev(K.newProduct({ name: "Feta", location: "fridge" })), ev(["receipt.map", { key: "FETA", product: "p-feta", perPack: 1 }]), ev(["receipt.map", { key: "BAG FOR LIFE", product: null }])];
  return { events, ev };
}

test("known lines go straight in, ignored and meat lines are skipped, new lines become questions", () => {
  const { events } = setup();
  const state = K.reduce(events);
  const { receipt } = R.checkReading(reading([
    { printed: "FETA", qty: 1, weight_kg: null, price: 1.29, guess: g() },
    { printed: "BAG FOR LIFE", qty: 1, weight_kg: null, price: 0.5, guess: g({ kind: "not_food" }) },
    { printed: "BEEF MINCE", qty: 1, weight_kg: null, price: 3, guess: g({ kind: "meat_or_fish" }) },
    { printed: "SPCY BEAN SPRL", qty: 2, weight_kg: null, price: 2.58, guess: g({ name: "Spicy bean burgers", location: "freezer", counted: true, per_pack: 4 }) },
    { printed: "KITCHEN ROLL", qty: 1, weight_kg: null, price: 1, guess: g({ kind: "not_food" }) },
  ]));
  const m = R.matchLines(receipt, R.dictionary(events), state.products);
  assert.deepEqual(m.known.map(k => k.product), ["p-feta"]);
  assert.deepEqual(m.skipped.map(s => s.why), ["ignored", "not vegetarian"]);
  assert.deepEqual(m.questions.map(q => q.line.key), ["SPCY BEAN SPRL", "KITCHEN ROLL"]);
  assert.equal(m.questions[1].answer.ignore, true);
});

test("a guess that names an existing product is offered as that product", () => {
  const { events } = setup();
  const { receipt } = R.checkReading(reading([{ printed: "FTA CHSE", qty: 1, weight_kg: null, price: 1, guess: g({ name: "feta" }) }]));
  const m = R.matchLines(receipt, R.dictionary(events), K.reduce(events).products);
  assert.equal(m.questions[0].answer.existing, "p-feta");
});

test("a reviewed receipt becomes products, dictionary entries, stock and a record; next time it just goes in", () => {
  const { events, ev } = setup();
  let state = K.reduce(events);
  const { receipt } = R.checkReading(reading([
    { printed: "FETA", qty: 1, weight_kg: null, price: 1.29, guess: g() },
    { printed: "SPCY BEAN SPRL", qty: 2, weight_kg: null, price: 2.58, guess: g({ name: "Spicy bean burgers", location: "freezer", counted: true, per_pack: 4 }) },
    { printed: "KITCHEN ROLL", qty: 1, weight_kg: null, price: 1, guess: g({ kind: "not_food" }) },
  ]));
  const matched = R.matchLines(receipt, R.dictionary(events), state.products);
  const answers = matched.questions.map(q => ({ ...q.answer }));
  const list = R.receiptEvents({ receipt, matched, answers, place: "home", products: state.products, usd: 0.002 });
  const all = [...events, ...list.map(ev)];
  state = K.reduce(all);
  assert.equal(state.stock.get("home").get("p-spicy-bean-burger").count, 8);
  assert.equal(state.stock.get("home").get("p-feta").level, "full");
  assert.equal(state.products.get("p-spicy-bean-burger").location, "freezer");
  const again = R.matchLines(receipt, R.dictionary(all), state.products);
  assert.equal(again.questions.length, 0);
  assert.equal(again.known.length, 2);
  assert.equal(again.skipped.length, 1);
  assert.ok(R.seenBefore(all, receipt));
});

test("photo pieces: wide photos are scaled to 1000 px, long ones cut with overlap and nothing missed", () => {
  const t1 = R.tiles(3000, 2000);
  assert.equal(t1.w, 1000); assert.equal(t1.tiles.length, 1);
  const t2 = R.tiles(1000, 4000);
  assert.ok(t2.tiles.length >= 4);
  assert.equal(t2.tiles.at(-1).y + t2.tiles.at(-1).h, 4000);
  for (let i = 1; i < t2.tiles.length; i++) assert.ok(t2.tiles[i].y < t2.tiles[i - 1].y + t2.tiles[i - 1].h);
});
