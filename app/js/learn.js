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
