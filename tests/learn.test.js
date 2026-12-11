import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as L from "../app/js/learn.js";
import { checkRecipe, checkIdeas } from "../app/js/checks.js";
import * as K from "../app/js/kitchen.js";
import { makeEvent } from "../app/js/events.js";
import { ideasRequest, recipeRequest, stockContext, cookPrefs } from "../app/js/cook.js";

const map = L.indexMap(L.MAP_FILES.flatMap(f => JSON.parse(readFileSync(`app/map/${f}.json`, "utf8"))));
let t = Date.UTC(2026, 11, 12);
const ev = (type, data) => makeEvent(type, data, { now: (t += 1000) });
const cook = (recipe, extra = {}) => { const s = ev("recipe.saved", { recipe }); return [s, ev("meal.cooked", { title: recipe.title, cuisine: recipe.cuisine, recipeId: s.id, ...extra })]; };

test("the map loads from the app folder", () => {
  assert.equal(map.list.length, 67);
  assert.ok(map.byId.get("template.lasagna").slots.includes("Creamy"));
});

test("what's next: ideas with their groundwork met come first; cooking moves an idea to 'practise'", () => {
  let next = L.teachNext(map, new Map());
  assert.ok(next.ready.every(e => e.needs.length === 0), "only ideas needing nothing at the start");
  assert.ok(!next.ready.some(e => e.id === "template.lasagna"));
  const events = [...cook({ title: "Soup", cuisine: "British", lesson: { map_id: "technique.dicing-onion" }, map_ids: ["technique.dicing-onion"] })];
  const seen = L.exposure(events);
  assert.equal(seen.get("technique.dicing-onion").cooked, 1);
  next = L.teachNext(map, seen, { limit: 80 });
  assert.ok(next.ready.some(e => e.id === "technique.sweating"), "sweating's groundwork (dicing) is now met");
  assert.deepEqual(next.practise.map(e => e.id), ["technique.dicing-onion"]);
});

test("a cuisine pulls its ideas forward", () => {
  const next = L.teachNext(map, new Map(), { cuisine: "Italian", limit: 80 });
  const firstNonFit = next.ready.findIndex(e => e.cuisines?.length && !e.cuisines.includes("Italian"));
  assert.ok(firstNonFit === -1 || next.ready.slice(firstNonFit).every(e => !(e.cuisines || []).includes("Italian")));
});

test("slot fillings come from cooked meals", () => {
  const events = [...cook({ title: "Squash lasagna", cuisine: "Italian", lesson: { map_id: "template.lasagna" }, map_ids: ["template.lasagna"],
    slots: [{ template: "template.lasagna", slot: "Wet sauce", with: "roast squash purée" }, { template: "template.lasagna", slot: "Creamy", with: "ricotta and lemon" }] })];
  const f = L.slotFillings(events, new Set(), "template.lasagna");
  assert.deepEqual(f["Creamy"], [{ with: "ricotta and lemon", title: "Squash lasagna" }]);
});

test("recipes must name a real lesson; unknown ideas and slots are dropped, not trusted", () => {
  const state = K.reduce([K.newProduct({ name: "Eggs", location: "fridge", amount: "count" }), K.addStock("home", "p-egg", 6)].map(([a, b]) => ev(a, b)));
  const r = { title: "Eggs", cuisine: "French", people: 1, nights: 1, total_minutes: 0, storage: null,
    lesson: { name: "Food keeps cooking", why: "x", map_id: "principle.carryover" }, map_ids: ["technique.eggs", "principle.made-up"],
    slots: [{ template: "template.frittata", slot: "Eggs", with: "4 eggs" }, { template: "template.frittata", slot: "Nonsense", with: "x" }],
    ingredients: [{ product_id: "p-egg", name: "Eggs", amount: "2", use: { count: 2, share: null }, to_buy: false }, { product_id: null, name: "Water", amount: "1 l", use: { count: null, share: null }, to_buy: false }],
    steps: [{ id: "s1", text: "Boil the eggs in a saucepan.", minutes: 7, kind: "waiting", after: [], timer: null, cue: null, why: "Off the heat early.", map_id: "principle.nope", taste: { do: "Salt", notice: "x" } },
      { id: "s2", text: "Cool them.", minutes: 1, kind: "active", after: ["s1"], timer: null, cue: null, why: null, map_id: null, taste: null }] };
  const c = checkRecipe(r, { state, place: "home", opts: { people: 1, nights: 1 }, kit: K.DEFAULT_KIT, map });
  assert.deepEqual(c.problems, []);
  assert.deepEqual(c.recipe.map_ids.sort(), ["principle.carryover", "technique.eggs"]);
  assert.equal(c.recipe.steps[0].map_id, null);
  assert.deepEqual(c.recipe.slots.map(x => x.slot), ["Eggs"]);
  const bad = checkRecipe({ ...r, lesson: { ...r.lesson, map_id: "principle.invented" } }, { state, place: "home", opts: { people: 1, nights: 1 }, kit: K.DEFAULT_KIT, map });
  assert.ok(bad.problems.some(p => p.includes("isn't on the cooking map")));
});

test("the requests carry what to teach next and the map", () => {
  const state = K.reduce([]);
  const teach = L.teachNext(map, new Map());
  const ir = ideasRequest({ stock: stockContext(state, "home"), kit: K.DEFAULT_KIT, opts: { people: 1, nights: 1, cheap: "normal" }, cuisines: ["Greek", "Thai", "Korean"], recent: [], teach });
  assert.match(ir.text, /Ready to learn .*principle\./);
  const rr = recipeRequest({ idea: { title: "x", cuisine: "Greek", one_line: "y", lesson_id: "principle.acid-brightens" }, stock: stockContext(state, "home"), kit: K.DEFAULT_KIT, opts: { people: 1, nights: 1 }, mapList: L.mapLines(map) });
  assert.match(rr.system, /use principle\.acid-brightens/);
  assert.match(rr.text, /template\.lasagna \| Lasagna & gratins \| slots: Sheets/);
  const ideas = checkIdeas({ ideas: [{ title: "Greek salad bowl", cuisine: "Greek", minutes: 15, nights: 1, one_line: "x", uses: [], to_buy: [], lesson_id: "principle.invented", lesson: "x" }] }, { state, place: "home", opts: {}, map });
  assert.equal(ideas.ideas[0].lesson_id, null);
});

import { notVegetarian } from "../app/js/checks.js";
test("taste and predict questions: kept when well formed, dropped when not", () => {
  const state = K.reduce([K.newProduct({ name: "Eggs", location: "fridge", amount: "count" }), K.addStock("home", "p-egg", 6)].map(([a, b]) => ev(a, b)));
  const base = () => ({ title: "Eggs", cuisine: "French", people: 1, nights: 1, total_minutes: 0, storage: null, lesson: { name: "x", why: "x", map_id: "principle.carryover" }, map_ids: [], slots: [],
    ingredients: [{ product_id: "p-egg", name: "Eggs", amount: "2", use: { count: 2, share: null }, to_buy: false }, { product_id: null, name: "Water", amount: "1 l", use: { count: null, share: null }, to_buy: false }],
    steps: [{ id: "s1", text: "Boil the eggs in a saucepan.", minutes: 7, kind: "waiting", after: [], timer: null, cue: null, why: null, map_id: null,
      taste: { do: "Salt one", notice: "Brighter", options: ["Saltier", "Brighter", "Sweeter"], answer: 1 }, predict: { question: "Off the heat when?", options: ["Early", "Late"], answer: 0 } },
      { id: "s2", text: "Cool.", minutes: 1, kind: "active", after: ["s1"], timer: null, cue: null, why: null, map_id: null, taste: null, predict: { question: "Q", options: ["a", "b"], answer: 7 } }] });
  const c = checkRecipe(base(), { state, place: "home", opts: { people: 1, nights: 1 }, kit: K.DEFAULT_KIT, map });
  assert.deepEqual(c.problems, []);
  assert.equal(c.recipe.steps[0].taste.answer, 1);
  assert.equal(c.recipe.steps[0].predict.options.length, 2);
  assert.equal(c.recipe.steps[1].predict, null);
  const b = base(); b.steps[0].taste.answer = 9;
  const c2 = checkRecipe(b, { state, place: "home", opts: { people: 1, nights: 1 }, kit: K.DEFAULT_KIT, map });
  assert.equal(c2.recipe.steps[0].taste.options, null); assert.equal(c2.recipe.steps[0].taste.do, "Salt one");
});

test("answers are counted per idea; met ideas feed predict-first", () => {
  const events = [ev("learn.answer", { map_id: "principle.acid-brightens", kind: "taste", right: true }), ev("learn.answer", { map_id: "principle.acid-brightens", kind: "predict", right: false })];
  const a = L.answers(events).get("principle.acid-brightens");
  assert.deepEqual([a.right, a.wrong, a.last], [1, 1, [true, false]]);
  const seen = new Map([["principle.acid-brightens", { cooked: 2 }], ["template.dal", { cooked: 0 }]]);
  assert.deepEqual(L.metIds(seen), ["principle.acid-brightens"]);
  const rr = recipeRequest({ idea: { title: "x", cuisine: "Greek", one_line: "y" }, stock: stockContext(K.reduce([]), "home"), kit: K.DEFAULT_KIT, opts: { people: 1, nights: 1 }, met: [] });
  assert.match(rr.system, /predict_q is "" on every step/);
});

test("reflection replies and ingredient cards are checked", () => {
  assert.deepEqual(L.checkReflect({ reply: " Richness wants acid. ", map_id: "principle.acid-brightens" }, map), { reply: "Richness wants acid.", map_id: "principle.acid-brightens" });
  assert.equal(L.checkReflect({ reply: "x", map_id: "principle.nope" }, map).map_id, null);
  assert.equal(L.checkReflect({ reply: "" }, map), null);
  const card = L.checkCard({ what: "Fermented garlic.", goes_with: ["mushrooms", "anchovies", "butter"], cuisines: ["Korean"], how: "Mash into butter.", veg_note: null }, notVegetarian);
  assert.deepEqual(card.goes_with, ["mushrooms", "butter"]);
  const events = [ev("ingredient.card", { product: "p-black-garlic", card })];
  assert.equal(L.ingredientCards(events).get("p-black-garlic").what, "Fermented garlic.");
});

test("levels: Shown after one meal; Named after 3 meals and a right answer; Yours after a sound plan; drops when the steps keep being needed", () => {
  const id = "base.soffritto";
  const meal = () => cook({ title: "Ragu", cuisine: "Italian", lesson: { map_id: id }, map_ids: [id] });
  let events = [...meal()];
  assert.equal(L.levels(events).get(id).level, 1);
  events.push(...meal(), ...meal());
  assert.equal(L.levels(events).get(id).level, 1, "3 meals but no right answer yet");
  assert.match(L.nextStep(L.levels(events).get(id)), /get one question about it right/i);
  events.push(ev("learn.answer", { map_id: id, kind: "taste", right: true }));
  assert.equal(L.levels(events).get(id).level, 2);
  assert.deepEqual(L.namedIds(L.levels(events)), [id]);
  events.push(ev("plan.coached", { map_id: id, sound: true }));
  assert.equal(L.levels(events).get(id).level, 3);
  const two = [...events, ev("card.review", { map_id: id, right: false }), ev("card.review", { map_id: id, right: false })];
  assert.equal(L.levels(two).get(id).level, 2, "two missed cards in a row drop a level");
  const recent = events.filter(e => e.type === "meal.cooked").slice(-3);
  const peek = [...events.filter(e => e.type !== "plan.coached"), ...recent.slice(0, 2).map(m => ev("learn.hint", { map_id: id, recipeId: m.recipeId }))];
  assert.equal(L.levels(peek).get(id).level, 1, "Named drops to Shown when the steps were needed on 2 of the last 3");
  assert.equal(L.levels(peek).get(id).dropped, "needed the steps on most recent meals");
});

test("fading: the request asks for short steps on Named ideas, and sub-steps survive the checks", () => {
  const rr = recipeRequest({ idea: { title: "x", cuisine: "Italian", one_line: "y" }, stock: stockContext(K.reduce([]), "home"), kit: K.DEFAULT_KIT, opts: { people: 1, nights: 1 }, named: ["base.soffritto"] });
  assert.match(rr.system, /Fading help: .*base\.soffritto/);
  assert.match(recipeRequest({ idea: { title: "x", cuisine: "Italian", one_line: "y" }, stock: stockContext(K.reduce([]), "home"), kit: K.DEFAULT_KIT, opts: { people: 1, nights: 1 } }).system, /detail is \[\] on every step/);
});

test("review: only met ideas' cards; right answers space out (1, 3, 7… days); a miss comes back in minutes", () => {
  const id = "principle.acid-brightens";
  const events = [...cook({ title: "Bean salad", cuisine: "Greek", lesson: { map_id: id }, map_ids: [id] })];
  let cards = L.cardSchedule(map, events);
  assert.deepEqual([...new Set(cards.map(c => c.map_id))], [id], "only the idea that was cooked");
  assert.equal(cards.length, map.byId.get(id).cards.length);
  const card = cards[0].id, T = Date.parse("2026-12-13T09:00:00Z");
  const review = (right, at) => ({ ...makeEvent("card.review", { card, map_id: id, right }, { now: at }), at: new Date(at).toISOString() });
  const r1 = review(true, T);
  cards = L.cardSchedule(map, [...events, r1]);
  assert.equal(cards.find(c => c.id === card).due, T + 864e5);
  assert.equal(L.dueCards(cards, T + 3600e3).some(c => c.id === card), false);
  assert.equal(L.dueCards(cards, T + 2 * 864e5).some(c => c.id === card), true);
  const r2 = review(true, T + 864e5);
  assert.equal(L.cardSchedule(map, [...events, r1, r2]).find(c => c.id === card).due, T + 864e5 + 3 * 864e5);
  const miss = review(false, T + 5 * 864e5);
  const after = L.cardSchedule(map, [...events, r1, r2, miss]).find(c => c.id === card);
  assert.equal(after.due, T + 5 * 864e5 + 10 * 60e3); assert.equal(after.streak, 0);
});

test("plan it yourself: coaching is checked; a sound plan leaves plan.coached for the ideas it handled, which makes a Named idea Yours", () => {
  const raw = { title: "Squash lasagna", good: ["Ricotta and lemon is a bright creamy layer.", "Add anchovies for depth."], missing: ["A drier filling: roast the squash first."],
    uses: ["template.lasagna", "technique.roasting-veg", "principle.made-up"], question: "What will cut the richness?", sound: true, sound_for: ["template.lasagna", "principle.acid-brightens"] };
  const c = L.checkCoach(raw, map, notVegetarian);
  assert.deepEqual(c.uses, ["template.lasagna", "technique.roasting-veg"]);
  assert.deepEqual(c.sound_for, ["template.lasagna"], "only ideas the plan uses");
  assert.equal(c.good.length, 1, "the anchovy point is dropped");
  assert.equal(L.checkCoach({ ...raw, sound: false }, map, notVegetarian).sound_for.length, 0);
  const evs = L.coachEvents(c, "my plan");
  assert.deepEqual(evs.map(([t, d]) => [t, d.map_id, d.sound]), [["plan.coached", "template.lasagna", true]]);
  const idea = L.planIdea(c, "Squash, ricotta, lemon, sage", "template.lasagna");
  assert.equal(idea.lesson_id, "template.lasagna"); assert.match(idea.one_line, /Follow the cook's own plan exactly/);
  const p = cookPrefs([{ type: "coach.model", model: "claude-sonnet-5-5" }]);
  assert.equal(p.coachModel, "claude-sonnet-5-5");
});
