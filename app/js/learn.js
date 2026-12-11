// The cooking map in use (docs/18): reading it, what the cook has met, what they're ready for next, and what has
// filled each template's slots. Pure: the map entries are passed in (main.js fetches app/map/*.json).

export const MAP_FILES = ["principles", "bases", "techniques", "templates", "ratios"];
export const KIND_NAMES = [["template", "Templates"], ["base", "Flavour bases"], ["principle", "Principles"], ["technique", "Techniques"], ["ratio", "Ratios"]];

export function indexMap(entries) {
  return { list: entries, byId: new Map(entries.map(e => [e.id, e])) };
}

/** Meals the cook has cooked from recipes this app wrote (most recent last), with the recipe each used. */
function cookedRecipes(events, undone) {
  const recipes = new Map(events.filter(e => e.type === "recipe.saved" && !undone.has(e.id)).map(e => [e.id, e.recipe]));
  return events.filter(e => e.type === "meal.cooked" && !undone.has(e.id)).map(m => ({ meal: m, recipe: recipes.get(m.recipeId) || null })).filter(x => x.recipe);
}

/**
 * Per idea: how many cooked meals used it, and when last. (Levels proper arrive in step 6a; for now an idea is
 * "met" once a cooked meal has used it.)
 */
export function exposure(events, undone = new Set()) {
  const out = new Map();
  for (const { meal, recipe } of cookedRecipes(events, undone)) {
    const ids = new Set([...(recipe.map_ids || []), recipe.lesson?.map_id].filter(Boolean));
    for (const id of ids) {
      const x = out.get(id) || { cooked: 0, last: null, meals: [] };
      x.cooked++; x.last = meal.at; x.meals.push({ title: meal.title, at: meal.at, rating: meal.rating, lesson: recipe.lesson?.map_id === id });
      out.set(id, x);
    }
  }
  return out;
}

/**
 * What to teach next: ideas not met yet whose groundwork is met (or that need nothing), simplest first; then
 * met ideas not used for longest (to practise). Cuisine-matched ideas first when a cuisine is given.
 */
export function teachNext(map, seen, { cuisine = null, limit = 12 } = {}) {
  const met = id => (seen.get(id)?.cooked || 0) > 0;
  const fits = e => !cuisine || !e.cuisines?.length || e.cuisines.some(c => c.toLowerCase() === cuisine.toLowerCase());
  const ready = map.list.filter(e => !met(e.id) && e.needs.every(met));
  const practise = map.list.filter(e => met(e.id)).sort((a, b) => (seen.get(a.id).last < seen.get(b.id).last ? -1 : 1));
  const byFit = arr => [...arr.filter(fits), ...arr.filter(e => !fits(e))];
  return { ready: byFit(ready).slice(0, limit), practise: byFit(practise).slice(0, 4) };
}

/** The map as Claude sees it: one compact line per idea. */
export const mapLines = map => map.list.map(e => `${e.id} | ${e.name}${e.slots ? ` | slots: ${e.slots.join(", ")}` : ""}`);

/** For a template: every cooked meal's filling of each slot. */
export function slotFillings(events, undone, templateId) {
  const out = {};
  for (const { meal, recipe } of cookedRecipes(events, undone))
    for (const s of recipe.slots || []) if (s.template === templateId && s.with) (out[s.slot] ||= []).push({ with: s.with, title: meal.title });
  return out;
}

/** Ideas the cook has met (for predict-first questions: never ask about what hasn't been taught). */
export const metIds = seen => [...seen.entries()].filter(([, x]) => x.cooked > 0).map(([id]) => id);

// ---- answers on the cooking screen (taste and predict), kept for levels (6a) ----
/** Per idea: right and wrong answers, newest last. */
export function answers(events, undone = new Set()) {
  const out = new Map();
  for (const e of events) {
    if (e.type !== "learn.answer" || undone.has(e.id) || !e.map_id) continue;
    const x = out.get(e.map_id) || { right: 0, wrong: 0, last: [] };
    e.right ? x.right++ : x.wrong++; x.last.push(!!e.right);
    out.set(e.map_id, x);
  }
  return out;
}

// ---- reflection replies (docs/18 §4) ----
export const REFLECT_SYSTEM = `A vegetarian home cook is learning to cook by intuition. After a meal they wrote what they'd change. Reply in one or two plain, friendly sentences that name the cooking idea behind their note and what to try next time (for example: "A bit heavy" → "Richness wants acid: next time a squeeze of lemon or a spoon of yoghurt at the end."). No preamble. map_id: the idea from the cooking map the reply is about (exactly as listed), or null if none fits.`;
export const REFLECT_SCHEMA = { type: "object", additionalProperties: false, required: ["reply", "map_id"], properties: { reply: { type: "string" }, map_id: { anyOf: [{ type: "string" }, { type: "null" }] } } };
export const reflectText = ({ note, title, lesson, mapList }) => `The meal: ${title}${lesson ? ` (its lesson: ${lesson})` : ""}.\nTheir note: "${String(note).slice(0, 300)}"\n\nThe cooking map (id | name):\n${mapList.join("\n")}`;
export function checkReflect(raw, map) {
  const reply = String(raw?.reply || "").trim().slice(0, 300);
  if (!reply) return null;
  return { reply, map_id: map?.byId.has(raw.map_id) ? raw.map_id : null };
}
/** Replies by meal id (the latest wins). */
export function reflections(events, undone = new Set()) {
  const out = new Map();
  for (const e of events) if (e.type === "meal.reflection" && !undone.has(e.id)) out.set(e.meal, e);
  return out;
}

// ---- ingredient cards (docs/18 §1) ----
export const CARD_SYSTEM = `You write a short card about one ingredient for a vegetarian home cook in the UK who is learning what goes with what. Plain British English. what: one or two sentences on what it is and what it tastes like. goes_with: four to six things it pairs well with (vegetarian only). cuisines: up to three cuisines that use it. how: one or two sentences on how to cook with it or treat it. veg_note: if vegetarians should check something about it (for example animal rennet in some cheeses), say so in one sentence, else null.`;
export const CARD_SCHEMA = { type: "object", additionalProperties: false, required: ["what", "goes_with", "cuisines", "how", "veg_note"], properties: {
  what: { type: "string" }, goes_with: { type: "array", items: { type: "string" } }, cuisines: { type: "array", items: { type: "string" } }, how: { type: "string" }, veg_note: { anyOf: [{ type: "string" }, { type: "null" }] } } };
export function checkCard(raw, notVegetarian) {
  if (!raw?.what) return null;
  return { what: String(raw.what).slice(0, 300), goes_with: (raw.goes_with || []).map(String).filter(g => !notVegetarian(g).length).slice(0, 6),
    cuisines: (raw.cuisines || []).map(String).slice(0, 3), how: String(raw.how || "").slice(0, 300), veg_note: raw.veg_note ? String(raw.veg_note).slice(0, 200) : null };
}
/** Cards by product id (the latest wins). */
export function ingredientCards(events, undone = new Set()) {
  const out = new Map();
  for (const e of events) if (e.type === "ingredient.card" && !undone.has(e.id)) out.set(e.product, e.card);
  return out;
}
