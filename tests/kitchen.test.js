import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEvent, mergeEvents } from "../app/js/events.js";
import * as K from "../app/js/kitchen.js";

let t = Date.UTC(2026, 11, 10, 9);
const ev = ([type, data], device = "phone") => makeEvent(type, data, { device, now: (t += 1000) });

test("names: matching ignores case and plurals, ids come from the name", () => {
  assert.equal(K.normalName(" Spring Onions "), "spring onion");
  assert.equal(K.normalName("Tomatoes"), "tomato");
  assert.equal(K.normalName("berries"), "berry");
  assert.equal(K.normalName("Pomegranate molasses"), "pomegranate molasses");
  assert.equal(K.normalName("hummus"), "hummus");
  assert.equal(K.productId("Aubergines"), K.productId("aubergine"));
});

test("the same product added on two devices is one product after sync", () => {
  const a = [ev(K.newProduct({ name: "feta", location: "fridge" }), "phone")];
  const b = [ev(K.newProduct({ name: "Feta", location: "fridge" }), "mac")];
  const s = K.reduce(mergeEvents(a, b));
  assert.equal(s.products.size, 1);
});

test("Home exists from the start; places can be added and renamed", () => {
  let s = K.reduce([]);
  assert.deepEqual([...s.places.keys()], ["home"]);
  const add = ev(K.addPlace("Second kitchen"));
  s = K.reduce([add, ev(["place.rename", { target: add.place.id, name: "Other kitchen" }])]);
  assert.equal(s.places.get(add.place.id).name, "Other kitchen");
});

test("buying adds to counts and fills levels; setting overrides", () => {
  const events = [
    ev(K.newProduct({ name: "Eggs", location: "fridge", amount: "count", pack: 6 })),
    ev(K.newProduct({ name: "Feta", location: "fridge" })),
    ev(K.addStock("home", K.productId("eggs"))),
    ev(K.addStock("home", K.productId("eggs"), 2)),
    ev(K.addStock("home", K.productId("feta"))),
    ev(K.setLevel("home", K.productId("feta"), "low")),
  ];
  const s = K.reduce(events);
  const stock = s.stock.get("home");
  assert.equal(stock.get("p-egg").count, 8);
  assert.equal(stock.get("p-feta").level, "low");
});

test("stock is per place", () => {
  const p = ev(K.newProduct({ name: "Rice" }));
  const s = K.reduce([p, ev(K.addStock("home", "p-rice")), ev(K.addPlace("Other")), ]);
  assert.ok(s.stock.get("home").has("p-rice"));
  assert.equal(s.stock.get("pl-other"), undefined);
});

test("undo cancels an event, and undoing the undo brings it back", () => {
  const p = ev(K.newProduct({ name: "Feta", location: "fridge" }));
  const add = ev(K.addStock("home", "p-feta"));
  const out = ev(K.setLevel("home", "p-feta", "out"));
  const u1 = ev(K.undo(out.id));
  assert.equal(K.reduce([p, add, out, u1]).stock.get("home").get("p-feta").level, "full");
  const u2 = ev(K.undo(u1.id));
  assert.equal(K.reduce([p, add, out, u1, u2]).stock.get("home").get("p-feta").level, "out");
});

test("the kitchen view groups by location, hides out and always-there items, puts use-soon first", () => {
  const now = Date.parse("2026-12-20T09:00:00Z");
  const events = [
    ev(K.newProduct({ name: "Spinach", location: "fridge", freshDays: 5 })),
    ev(K.newProduct({ name: "Apples", location: "fridge" })),
    ev(K.newProduct({ name: "Salt", location: "cupboard", always: true })),
    ev(K.newProduct({ name: "Peas", location: "freezer" })),
    ev(K.addStock("home", "p-spinach")), ev(K.addStock("home", "p-apple")), ev(K.addStock("home", "p-salt")), ev(K.addStock("home", "p-pea")),
    ev(K.setLevel("home", "p-pea", "out")),
    ev(K.moveItem("home", "p-apple", "side")),
  ];
  const v = K.kitchenView(K.reduce(events), "home", now);
  assert.deepEqual(v.byLocation.fridge.map(r => r.name), ["Spinach"]);
  assert.equal(v.byLocation.fridge[0].fresh, "check");   // 10 days into a 5-day life: the fridge check asks
  assert.deepEqual(v.toCheck.map(r => r.name), ["Spinach"]);
  assert.deepEqual(v.byLocation.side.map(r => r.name), ["Apples"]);
  assert.deepEqual(v.out.map(r => r.name), ["Peas"]);
  assert.deepEqual(v.always.map(r => r.name), ["Salt"]);
  assert.equal(K.kitchenView(K.reduce(events), "home", now, "spin").total, 1);
});

test("an item that comes back from out counts as fresh again", () => {
  const events = [ev(K.newProduct({ name: "Coriander", location: "fridge", freshDays: 7 })), ev(K.addStock("home", "p-coriander"))];
  const first = Date.parse(events[1].at);
  events.push(ev(K.setLevel("home", "p-coriander", "out")));
  t += 10 * 864e5;
  events.push(ev(K.setLevel("home", "p-coriander", "full")));
  const it = K.reduce(events).stock.get("home").get("p-coriander");
  assert.ok(Date.parse(it.addedAt) > first + 9 * 864e5);
});

test("bad input is refused when building events", () => {
  assert.throws(() => K.newProduct({ name: " " }));
  assert.throws(() => K.newProduct({ name: "x", location: "garage" }));
  assert.throws(() => K.setLevel("home", "p-x", "half"));
  assert.deepEqual(K.editProduct("p-x", { name: "Y", id: "hack" })[1].changes, { name: "Y" });
});

test("history lines", () => {
  const p = ev(K.newProduct({ name: "Feta", location: "fridge" }));
  const s = K.reduce([p]);
  assert.equal(K.describe(ev(K.setLevel("home", "p-feta", "low")), s), "Feta → low");
  assert.equal(K.describe(p, s), "New: Feta (fridge)");
});

test("usual life: set by the cook, else guessed from the name and place; cupboard and freezer keep", () => {
  assert.equal(K.usualLife({ name: "Coriander", location: "fridge" }), 7);
  assert.equal(K.usualLife({ name: "Sourdough", location: "side" }), 5);
  assert.equal(K.usualLife({ name: "Courgettes", location: "fridge" }), 10);
  assert.equal(K.usualLife({ name: "Coriander", location: "fridge", freshDays: 3 }), 3);
  assert.equal(K.usualLife({ name: "Chickpeas", location: "cupboard" }), null);
  assert.equal(K.usualLife({ name: "Peas", location: "freezer" }), null);
});

test("fridge check: still here stops asking for half a life; going off means use now; buying again resets", () => {
  const day = 864e5, t0 = Date.parse("2026-12-01T09:00:00Z");
  const mk = (type, data, at) => ({ ...data, id: `e${at}-${type}`, type, at: new Date(at).toISOString(), device: "t" });
  const p = mk(...K.newProduct({ name: "Coriander", location: "fridge" }), t0);
  const add = mk(...K.addStock("home", "p-coriander"), t0 + 1);
  const fresh = (events, now) => K.kitchenView(K.reduce(events), "home", now).byLocation.fridge[0].fresh;
  assert.equal(fresh([p, add], t0 + 3 * day), null);
  assert.equal(fresh([p, add], t0 + 5 * day), "soon");
  assert.equal(fresh([p, add], t0 + 8 * day), "check");
  const still = mk("stock.checked", { place: "home", product: "p-coriander" }, t0 + 8 * day);
  assert.equal(fresh([p, add, still], t0 + 10 * day), "soon");
  assert.equal(fresh([p, add, still], t0 + 12 * day), "check");
  const off = mk("stock.flag", { place: "home", product: "p-coriander", useNow: true }, t0 + 12 * day);
  assert.equal(fresh([p, add, still, off], t0 + 12 * day), "now");
  const again = mk(...K.addStock("home", "p-coriander"), t0 + 13 * day);
  assert.equal(fresh([p, add, still, off, again], t0 + 13 * day), null);
});

test("switching an item between level and count doesn't make it look out (the cook's report)", () => {
  const events = [ev(K.newProduct({ name: "Bananas", location: "side" })), ev(K.addStock("home", "p-banana"))];
  events.push(ev(K.editProduct("p-banana", { amount: "count" })));
  let it = K.reduce(events).stock.get("home").get("p-banana");
  assert.equal(it.count, 1);
  assert.ok(!K.isOut(it, K.reduce(events).products.get("p-banana")));
  events.push(ev(K.setCount("home", "p-banana", 6)), ev(K.editProduct("p-banana", { amount: "level" })));
  const s = K.reduce(events); it = s.stock.get("home").get("p-banana");
  assert.equal(it.level, "full"); assert.ok(!K.isOut(it, s.products.get("p-banana")));
  const kiwi = K.productId("Kiwis");
  const out = [ev(K.newProduct({ name: "Kiwis" })), ev(K.addStock("home", kiwi)), ev(K.setLevel("home", kiwi, "out")), ev(K.editProduct(kiwi, { amount: "count" }))];
  assert.ok(K.isOut(K.reduce(out).stock.get("home").get(kiwi), K.reduce(out).products.get(kiwi)), "something already out stays out");
});

test("use-by: days left for short-life items, and a going-off list", () => {
  const T = Date.parse("2026-12-01T09:00:00Z");
  const mk = (type, data, at) => ({ ...data, id: `u${at}-${type}`, type, at: new Date(at).toISOString(), device: "t" });
  const events = [mk(...K.newProduct({ name: "Spinach", location: "fridge" }), T), mk(...K.addStock("home", "p-spinach"), T + 1),
    mk(...K.newProduct({ name: "Chickpeas", location: "cupboard" }), T + 2), mk(...K.addStock("home", "p-chickpea"), T + 3)];
  const v = K.kitchenView(K.reduce(events), "home", T + 2 * 864e5);
  assert.equal(v.byLocation.fridge[0].daysLeft, 3);
  assert.equal(v.byLocation.cupboard[0].daysLeft, null);
  assert.deepEqual(K.kitchenView(K.reduce(events), "home", T + 4 * 864e5).goingOff.map(r => r.name), ["Spinach"]);
});

test("everyday items: the level is estimated from how fast they go; a level set by hand restarts it", () => {
  const day = 864e5, T = Date.parse("2026-12-01T08:00:00Z");
  const mk = (type, data, at) => ({ ...data, id: `d${at}-${type}`, type, at: new Date(at).toISOString(), device: "t" });
  const base = [mk(...K.newProduct({ name: "Milk", location: "fridge", everyday: true }), T), mk(...K.addStock("home", "p-milk"), T),
    mk(...K.addStock("home", "p-milk"), T + 4 * day)];   // bought every 4 days
  const row = (events, at) => K.kitchenView(K.reduce(events), "home", at).byLocation.fridge[0];
  assert.equal(K.typicalDays(K.reduce(base).stock.get("home").get("p-milk"), { everyday: true }), 4);
  assert.equal(row(base, T + 4 * day + 0.5 * day).estimated, "full");
  assert.equal(row(base, T + 4 * day + 2 * day).estimated, "some");
  assert.equal(row(base, T + 4 * day + 3.2 * day).estimated, "low");
  assert.equal(row(base, T + 4 * day + 3.9 * day).estimated, "out");
  const set = [...base, mk(...K.setLevel("home", "p-milk", "full"), T + 7 * day)];
  assert.equal(row(set, T + 7.5 * day).estimated, "full", "a level set by hand restarts the estimate");
  const plain = [mk(...K.newProduct({ name: "Rice" }), T), mk(...K.addStock("home", "p-rice"), T)];
  assert.equal(K.kitchenView(K.reduce(plain), "home", T + 99 * day).byLocation.cupboard[0].estimated, undefined, "only everyday items are estimated");
});

test("a use-by date the cook sets beats the usual life; restocking clears it", () => {
  const T = Date.parse("2026-12-11T12:00:00Z"), day = 864e5;
  const events = [ev(K.newProduct({ name: "Greek yoghurt", location: "fridge" })), ev(K.addStock("home", "p-greek-yoghurt")),
    ev(["stock.useby", { place: "home", product: "p-greek-yoghurt", date: "2026-12-13" }])];
  let st = K.reduce(events), it = st.stock.get("home").get("p-greek-yoghurt"), p = st.products.get("p-greek-yoghurt");
  assert.equal(it.useBy, "2026-12-13");
  assert.equal(K.daysLeft(it, p, T), 2); assert.equal(K.freshness(it, p, T), "soon");
  assert.equal(K.freshness(it, p, T + 2 * day), "now"); assert.equal(K.freshness(it, p, T + 3 * day), "check");
  st = K.reduce([...events, ev(K.addStock("home", "p-greek-yoghurt"))]);
  assert.equal(st.stock.get("home").get("p-greek-yoghurt").useBy, null);
});
