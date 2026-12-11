import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEvent } from "../app/js/events.js";
import * as K from "../app/js/kitchen.js";
import * as C from "../app/js/cook.js";
import { notVegetarian, missingKit, checkIdeas, checkRecipe } from "../app/js/checks.js";
import { schedule, ordered } from "../app/js/schedule.js";

let t = Date.UTC(2026, 11, 11);
const ev = ([type, data]) => makeEvent(type, data, { now: (t += 1000) });
function kitchen() {
  const list = [
    K.newProduct({ name: "Halloumi", location: "fridge" }), K.newProduct({ name: "Butter beans", amount: "count", pack: 1 }),
    K.newProduct({ name: "Spinach", location: "fridge", freshDays: 5 }), K.newProduct({ name: "Lemons", location: "fridge", amount: "count" }),
    K.newProduct({ name: "Vegetarian sausages", location: "freezer", amount: "count" }), K.newProduct({ name: "Olive oil", always: true }),
    K.newProduct({ name: "Peas", location: "freezer" }),
    K.addStock("home", "p-halloumi"), K.addStock("home", "p-butter-bean", 3), K.addStock("home", "p-spinach"), K.addStock("home", "p-lemon", 2),
    K.addStock("home", "p-vegetarian-sausage", 6), K.addStock("home", "p-olive-oil"), K.addStock("home", "p-pea"), K.setLevel("home", "p-pea", "out"),
  ].map(ev);
  return { events: list, state: K.reduce(list) };
}

test("rotation: never-cooked first in list order, then least recent; free text naming a cuisine wins", () => {
  const events = [{ type: "meal.cooked", cuisine: "Italian", at: "2026-12-01T00:00:00Z" }, { type: "meal.cooked", cuisine: "Thai", at: "2026-12-05T00:00:00Z" }];
  const r = C.rotation(["Italian", "Thai", "Korean"], events).map(x => x.cuisine);
  assert.deepEqual(r, ["Korean", "Italian", "Thai"]);
  assert.equal(C.namedCuisine("something north african please", C.CUISINES), "North African");
  assert.equal(C.namedCuisine("use the halloumi", C.CUISINES), null);
});

test("cook settings: cuisines and model are synced settings with safe defaults", () => {
  assert.equal(C.cookPrefs([]).model, "claude-haiku-5-5");
  const p = C.cookPrefs([{ type: "cuisines.set", items: ["Thai", "Greek"] }, { type: "cook.model", model: "claude-opus-5-5" }, { type: "cook.model", model: "gpt" }]);
  assert.deepEqual(p.cuisines, ["Thai", "Greek"]); assert.equal(p.model, "claude-opus-5-5");
});

test("the stock Claude sees: ids, amounts, use-soon, no out items", () => {
  const { state } = kitchen();
  const s = C.stockContext(state, "home", Date.parse("2026-12-15T00:00:00Z"));
  assert.ok(s.lines.some(l => l.startsWith("p-butter-bean | Butter beans | 3 (counted)")));
  assert.ok(s.lines.some(l => /p-spinach .*USE SOON/.test(l)));
  assert.ok(!s.lines.some(l => l.includes("Peas")));
  assert.deepEqual(s.always, ["p-olive-oil | Olive oil"]);
});

test("vegetarian check: catches meat, fish, rennet cheese and hidden fish; spares chickpeas, oyster mushrooms and qualified swaps", () => {
  assert.deepEqual(notVegetarian("Chicken and chorizo stew"), ["chicken", "chorizo"]);
  assert.equal(notVegetarian("a splash of fish sauce and some Parmesan").length, 2);
  assert.ok(notVegetarian("a splash of fish sauce").length > 0);
  assert.ok(notVegetarian("grated Parmesan").includes("parmesan"));
  assert.ok(notVegetarian("Worcestershire sauce").length);
  assert.deepEqual(notVegetarian("roast chickpeas with oyster mushrooms"), []);
  assert.deepEqual(notVegetarian("vegetarian chorizo and vegan Worcestershire sauce"), []);
  assert.deepEqual(notVegetarian("kombu dashi"), []);
  assert.deepEqual(notVegetarian("hummus and bean wraps"), []);
});

test("kit check: no blender unless there's one (or a stick blender)", () => {
  assert.deepEqual(missingKit("Blitz the beans in a blender", K.DEFAULT_KIT), ["blender"]);
  assert.deepEqual(missingKit("Blitz the beans", [...K.DEFAULT_KIT, "stick-blender"]), []);
  assert.deepEqual(missingKit("Simmer gently; roast in the oven", K.DEFAULT_KIT), []);
  assert.deepEqual(missingKit("Microwave for 2 minutes", K.DEFAULT_KIT), ["microwave"]);
});

test("schedule: one cook does hands-on steps in turn; waits run alongside; cues come early", () => {
  const steps = [
    { id: "a", kind: "active", minutes: 5, after: [] },                     // chop
    { id: "b", kind: "waiting", minutes: 20, after: ["a"], cue: { text: "Oven on", lead_minutes: 10 } },   // roast
    { id: "c", kind: "active", minutes: 8, after: [] },                     // make the sauce while it roasts
    { id: "d", kind: "active", minutes: 2, after: ["b", "c"] },             // serve
  ];
  const s = schedule(steps);
  const at = Object.fromEntries(s.rows.map(r => [r.id, r]));
  assert.deepEqual([at.a.start, at.b.start, at.c.start, at.d.start], [0, 5, 5, 25]);
  assert.equal(s.total, 27);
  assert.equal(s.cues[0].at, 0);   // 10 minutes before a step at 5 can't be before the start
  assert.equal(at.b.lane, 1); assert.equal(at.c.lane, 0);
  assert.throws(() => ordered([{ id: "x", after: ["y"] }, { id: "y", after: ["x"] }]), /loop/);
  assert.throws(() => ordered([{ id: "x", after: ["nope"] }]), /doesn't exist/);
});

const goodRecipe = () => ({
  title: "Charred halloumi with butter beans", cuisine: "Levantine", people: 1, nights: 1, total_minutes: 0,
  lesson: { name: "Acid brightens", why: "Lemon lifts rich, salty food." }, storage: null,
  ingredients: [
    { product_id: "p-halloumi", name: "Halloumi", amount: "1 block", use: { count: null, share: "all" }, to_buy: false },
    { product_id: "p-butter-bean", name: "Butter beans", amount: "1 tin", use: { count: 1, share: null }, to_buy: false },
    { product_id: null, name: "Olive oil", amount: "1 tbsp", use: { count: null, share: "a little" }, to_buy: false },
    { product_id: "p-lemon", name: "Lemon", amount: "1", use: { count: 1, share: null }, to_buy: false },
  ],
  steps: [
    { id: "s1", text: "Warm the beans in a saucepan on a medium flame.", minutes: 8, kind: "waiting", after: [], timer: null, cue: null, why: null, taste: null },
    { id: "s2", text: "Fry the halloumi in a dry frying pan on a high flame.", minutes: 6, kind: "active", after: [], timer: null, cue: null, why: "Browning is flavour.", taste: null },
    { id: "s3", text: "Taste the beans, add lemon, taste again.", minutes: 1, kind: "active", after: ["s1"], timer: null, cue: null, why: null, taste: { do: "Add half the lemon", notice: "Brighter" } },
  ] });
const opts = { people: 1, nights: 1, quick: true, cheap: "normal" };

test("a good recipe passes, with small slips fixed (missing timer, an always-there id)", () => {
  const { state } = kitchen();
  const { recipe, problems } = checkRecipe(goodRecipe(), { state, place: "home", opts, kit: K.DEFAULT_KIT });
  assert.deepEqual(problems, []);
  assert.deepEqual(recipe.steps[0].timer, { minutes: 8, label: "Warm the beans in" });
  assert.equal(recipe.ingredients[2].product_id, "p-olive-oil");
  assert.equal(recipe.total_minutes, 9);   // the taste step waits for the 8-minute beans
});

test("a recipe is refused for meat, missing stock, too many, cheap-with-shopping, no taste, wrong nights, a loop", () => {
  const { state } = kitchen();
  const r = goodRecipe();
  r.ingredients.push({ product_id: null, name: "Chorizo", amount: "50 g", use: { count: null, share: null }, to_buy: false });
  r.ingredients[1].use.count = 5;
  r.ingredients.push({ product_id: null, name: "Pomegranate", amount: "1", use: { count: null, share: null }, to_buy: true });
  r.steps[2].taste = null;
  r.nights = 2;
  r.steps[0].after = ["s3"];
  const { problems } = checkRecipe(r, { state, place: "home", opts: { ...opts, cheap: "cheap" }, kit: K.DEFAULT_KIT });
  const all = problems.join(" | ");
  for (const want of ["Not vegetarian: chorizo", "isn't in this kitchen", "only 3", "cook chose cheap", "No taste checkpoint", "asked for 1", "loop"])
    assert.ok(all.includes(want), `missing "${want}" in: ${all}`);
});

test("the cook's own 'Vegetarian sausages' are fine in the steps", () => {
  const { state } = kitchen();
  const r = goodRecipe();
  r.ingredients.push({ product_id: "p-vegetarian-sausage", name: "Vegetarian sausages", amount: "2", use: { count: 2, share: null }, to_buy: false });
  r.steps[1].text = "Brown the sausages in a frying pan.";
  assert.deepEqual(checkRecipe(r, { state, place: "home", opts, kit: K.DEFAULT_KIT }).problems, []);
});

test("ideas: unknown ids dropped, non-vegetarian and too-slow ideas removed", () => {
  const { state } = kitchen();
  const raw = { ideas: [
    { title: "Halloumi bean salad", cuisine: "Greek", minutes: 20, nights: 1, one_line: "Quick", uses: ["p-halloumi", "p-ghost"], to_buy: [], lesson: "acid" },
    { title: "Chicken traybake", cuisine: "British", minutes: 25, nights: 1, one_line: "x", uses: [], to_buy: [], lesson: "x" },
    { title: "Slow braise", cuisine: "French", minutes: 120, nights: 2, one_line: "x", uses: [], to_buy: [], lesson: "x" } ] };
  const { ideas, problems } = checkIdeas(raw, { state, place: "home", opts });
  assert.equal(ideas.length, 1); assert.deepEqual(ideas[0].uses, ["p-halloumi"]); assert.equal(problems.length, 2);
});

test("requests carry the stock, the kit, the rules and the rotation", () => {
  const { state } = kitchen();
  const stock = C.stockContext(state, "home");
  const r = C.ideasRequest({ stock, kit: K.DEFAULT_KIT, opts: { ...opts, nights: "auto", text: "" }, cuisines: ["Levantine", "Korean", "Italian"], recent: [] });
  assert.match(r.system, /vegetarian/); assert.match(r.system, /FAN oven/);
  assert.match(r.text, /idea 1 Levantine, idea 2 Korean, idea 3 Italian/);
  assert.match(r.text, /Kit: Fan oven, Gas hob, Air fryer, Rice cooker, Scales/);
  assert.match(r.text, /30 minutes or less/);
});
