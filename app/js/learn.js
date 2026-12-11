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
export const REFLECT_SYSTEM = `A vegetarian home cook is learning to cook by intuition. After a meal they wrote what they'd change. Reply in two to four plain, honest, friendly sentences: answer each point they raise (if they ask whether something went wrong, say what most likely did), name the cooking idea behind it and what to try next time (for example: "A bit heavy" → "Richness wants acid: next time a squeeze of lemon or a spoon of yoghurt at the end."). No preamble. map_id: the idea from the cooking map the reply is about (exactly as listed), or null if none fits.`;
export const REFLECT_SCHEMA = { type: "object", additionalProperties: false, required: ["reply", "map_id"], properties: { reply: { type: "string" }, map_id: { anyOf: [{ type: "string" }, { type: "null" }] } } };
export const reflectText = ({ note, title, lesson, mapList }) => `The meal: ${title}${lesson ? ` (its lesson: ${lesson})` : ""}.\nTheir note: "${String(note).slice(0, 1500)}"\n\nThe cooking map (id | name):\n${mapList.join("\n")}`;
export function checkReflect(raw, map) {
  const reply = String(raw?.reply || "").trim().slice(0, 900);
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

// ---- levels (docs/18 §3, D57): worked out from what the cook has done; never set by hand; can fall ----
export const LEVEL_NAMES = ["New", "Shown", "Named", "Yours"];
export const NAMED_AFTER = 3;

/**
 * Per idea: { level, cooked, right, wrong, plans, hints, dropped }.
 *   1 Shown  — cooked once
 *   2 Named  — cooked 3 times and one right answer (a taste/predict answer while cooking, or a card in Review)
 *   3 Yours  — Named, and one plan of their own coached as sound (6c)
 * Drops one level: the idea's cards missed twice in a row (most recent), or its hidden sub-steps opened on 2 of
 * the last 3 cooked meals that used it.
 */
export function levels(events, undone = new Set()) {
  const seen = exposure(events, undone);
  const live = events.filter(e => !undone.has(e.id));
  const out = new Map();
  const get = id => { if (!out.has(id)) out.set(id, { level: 0, cooked: seen.get(id)?.cooked || 0, right: 0, wrong: 0, cards: [], plans: 0, hints: new Set(), dropped: null }); return out.get(id); };
  for (const id of seen.keys()) get(id);
  for (const e of live) {
    if (!e.map_id) continue;
    if (e.type === "learn.answer") { const x = get(e.map_id); e.right ? x.right++ : x.wrong++; }
    if (e.type === "card.review") { const x = get(e.map_id); x.cards.push(!!e.right); if (e.right) x.right++; }
    if (e.type === "plan.coached" && e.sound) get(e.map_id).plans++;
    if (e.type === "learn.hint" && e.recipeId) get(e.map_id).hints.add(e.recipeId);
  }
  const recipes = new Map(live.filter(e => e.type === "recipe.saved").map(e => [e.id, e.recipe]));
  const mealsUsing = id => live.filter(e => e.type === "meal.cooked" && recipes.get(e.recipeId) && new Set([...(recipes.get(e.recipeId).map_ids || []), recipes.get(e.recipeId).lesson?.map_id]).has(id));
  for (const [id, x] of out) {
    let level = x.cooked >= 1 ? 1 : 0;
    if (x.cooked >= NAMED_AFTER && x.right >= 1) level = 2;
    if (level === 2 && x.plans >= 1) level = 3;
    const lastCards = x.cards.slice(-2);
    const last3 = mealsUsing(id).slice(-3);
    const peeked = last3.filter(m => x.hints.has(m.recipeId)).length;
    if (level >= 2 && lastCards.length === 2 && !lastCards[0] && !lastCards[1]) { level--; x.dropped = "missed its cards twice in a row"; }
    else if (level >= 2 && last3.length >= 2 && peeked >= 2) { level--; x.dropped = "needed the steps on most recent meals"; }
    x.level = level;
  }
  return out;
}

/** What it takes to reach the next level, in words. */
export function nextStep(x) {
  if (!x || x.level === 0) return "Cook a meal that uses it.";
  if (x.level === 1) {
    const more = Math.max(0, NAMED_AFTER - x.cooked);
    return [more ? `cook it ${more} more time${more > 1 ? "s" : ""}` : "", x.right ? "" : "get one question about it right (while cooking or in Review)"].filter(Boolean).join(" and ").replace(/^./, c => c.toUpperCase()) + " to reach Named.";
  }
  if (x.level === 2) return "Plan a meal with it yourself and have it coached as sound to make it Yours.";
  return "It's yours.";
}

/** For recipe requests: ideas the cook has Named (or made Yours), so their steps can be written short. */
export const namedIds = lv => [...lv.entries()].filter(([, x]) => x.level >= 2).map(([id]) => id);

// ---- Review (docs/18 §4, D56): the map's own cards, only for ideas the cook has met; spaced out as they stick ----
export const LADDER_DAYS = [1, 3, 7, 16, 35];
export const MISS_MINUTES = 10;

/** Every card the cook may see, with when it's next due. Card ids are "<map id>#<n>". */
export function cardSchedule(map, events, undone = new Set()) {
  const seen = exposure(events, undone);
  const history = new Map();
  for (const e of events) if (e.type === "card.review" && !undone.has(e.id)) (history.get(e.card) || history.set(e.card, []).get(e.card)).push(e);
  const cards = [];
  for (const entry of map.list) {
    if (!(seen.get(entry.id)?.cooked > 0)) continue;   // never test what hasn't been taught
    entry.cards.forEach((c, n) => {
      const id = `${entry.id}#${n}`, h = history.get(id) || [];
      let streak = 0;
      for (const r of h) streak = r.right ? streak + 1 : 0;
      const last = h.at(-1);
      const due = !last ? 0 : last.right ? Date.parse(last.at) + LADDER_DAYS[Math.min(streak, LADDER_DAYS.length) - 1] * 864e5 : Date.parse(last.at) + MISS_MINUTES * 60e3;
      cards.push({ id, map_id: entry.id, idea: entry.name, q: c.q, a: c.a, due, streak, reviews: h.length });
    });
  }
  return cards;
}

/** Cards due now, oldest first, at most `limit`. */
export const dueCards = (cards, now = Date.now(), limit = 10) => cards.filter(c => c.due <= now).sort((a, b) => a.due - b.due).slice(0, limit);

// ---- plan it yourself (docs/18 §6) ----
export const COACH_SYSTEM = `You coach a vegetarian home cook who is learning to cook by intuition. They wrote their own rough plan for a meal. Coach it; never replace it with your own recipe.
good: what's sound about it (one to three short points, naming the idea where you can). missing: what would make it better or what they've overlooked (zero to three short points: balance, texture, seasoning, method, timing). uses: the ideas from the cooking map the plan uses (ids exactly as listed). question: one question to make them think (not a quiz). sound: true if a cook following this plan would end up with a good meal. sound_for: the ideas in uses that the plan handles well (ids). title: a short name for their dish. Only suggest vegetarian things. Plain, warm British English.`;
export const COACH_SCHEMA = { type: "object", additionalProperties: false, required: ["title", "good", "missing", "uses", "question", "sound", "sound_for"], properties: {
  title: { type: "string" }, good: { type: "array", items: { type: "string" } }, missing: { type: "array", items: { type: "string" } },
  uses: { type: "array", items: { type: "string" } }, question: { type: "string" }, sound: { type: "boolean" }, sound_for: { type: "array", items: { type: "string" } } } };

export function coachText({ plan, focus, stockLines, alwaysNames, kitNames, mapList, friend = [] }) {
  return `Their plan:\n"""\n${String(plan).slice(0, 1500)}\n"""\n${focus ? `They're working on: ${focus.id} (${focus.name})${focus.slots ? `, whose slots are ${focus.slots.join(", ")}` : ""}.\n` : ""}
What's in their kitchen (id | name | amount | where):\n${stockLines.join("\n") || "(nothing listed)"}\nAlways there: ${alwaysNames.join(", ")}\nKit: ${kitNames.join(", ")}.
${friend.length ? `A friend who cooks by intuition taught them these moves:\n${friend.join("\n")}\n` : ""}
The cooking map (id | name | slots):\n${mapList.join("\n")}`;
}

/** Checks the coaching: real ids only, sound_for within uses, nothing that isn't vegetarian, short points. */
export function checkCoach(raw, map, notVegetarian) {
  const ids = arr => [...new Set((arr || []).filter(id => map?.byId.has(id)))];
  const pts = arr => (arr || []).map(x => String(x).trim()).filter(x => x && !notVegetarian(x).length).slice(0, 3).map(x => x.slice(0, 220));
  const uses = ids(raw?.uses);
  return { title: String(raw?.title || "Your plan").slice(0, 70), good: pts(raw?.good), missing: pts(raw?.missing), uses,
    question: String(raw?.question || "").slice(0, 220), sound: !!raw?.sound, sound_for: raw?.sound ? ids(raw?.sound_for).filter(id => uses.includes(id)) : [] };
}

/** The events a coached plan leaves behind: one plan.coached per idea it handled soundly (this is what makes an idea Yours). */
export const coachEvents = (coach, plan) => coach.sound_for.map(id => ["plan.coached", { map_id: id, sound: true, title: coach.title, plan: String(plan).slice(0, 500) }]);

/** The idea for writing their plan up as a recipe (the recipe request takes it like one of its own ideas). */
export const planIdea = (coach, plan, focusId) => ({ title: coach.title, cuisine: "the cook's own", one_line: `Follow the cook's own plan exactly, filling in amounts, timings and method: "${String(plan).slice(0, 1200)}"`, lesson_id: focusId || coach.sound_for[0] || coach.uses[0] || null, to_buy: [] });
