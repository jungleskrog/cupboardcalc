// Finishing a meal, the Journal and Cook again (docs/04 §6, docs/16 step 3c). Pure.
import { LEVELS, isOut, newProduct, productId, addStock, setLevel, setCount } from "./kitchen.js";

/** A level after using a share of it: all → out, most → low, half → one step down, a little → no change. */
export function levelAfter(level, share) {
  const i = LEVELS.indexOf(level);
  if (i < 0 || level === "out") return "out";
  if (share === "all") return "out";
  if (share === "most") return i >= 2 ? "out" : "low";
  if (share === "half") return LEVELS[Math.min(3, i + 1)];
  return level;
}

/** What the meal used, pre-filled for the cook to correct: one row per stock item the recipe used. */
export function usedRows(recipe, state, place) {
  const items = state.stock.get(place) || new Map();
  const rows = [], seen = new Set();
  for (const ing of recipe.ingredients || []) {
    const id = ing.product_id;
    if (!id || seen.has(id)) continue;
    const p = state.products.get(id), it = items.get(id);
    if (!p || !it || isOut(it, p) || p.always) continue;   // always-there items only change when the cook says they've run out
    seen.add(id);
    if (p.amount === "count") rows.push({ id, name: p.name, amount: "count", from: it.count, to: Math.max(0, it.count - (ing.use?.count || 1)) });
    else rows.push({ id, name: p.name, amount: "level", from: it.level, to: levelAfter(it.level, ing.use?.share || "half") });
  }
  return rows;
}

/** Portions left over: nights after tonight × people. */
export const leftoverPortions = recipe => Math.max(0, ((recipe.nights || 1) - 1) * (recipe.people || 1));

/**
 * The events a finished meal becomes: stock changes (only rows that changed), leftovers (a counted product in the
 * fridge or freezer, lasting the recipe's storage days), and the meal record for the Journal and the rotation.
 */
export function finishEvents({ recipe, recipeId, place, rows, rating, note, leftovers, startedAt, now = Date.now() }) {
  const out = [];
  for (const r of rows) if (r.to !== r.from) out.push(r.amount === "count" ? setCount(place, r.id, r.to) : setLevel(place, r.id, r.to));
  if (leftovers?.portions > 0) {
    const name = `Leftovers: ${recipe.title}`.slice(0, 60);
    out.push(newProduct({ name, location: leftovers.freeze ? "freezer" : "fridge", amount: "count", pack: 1, freshDays: leftovers.freeze ? 90 : Math.max(1, recipe.storage?.days || 3) }));
    out.push(addStock(place, productId(name), leftovers.portions));
  }
  out.push(["meal.cooked", { title: recipe.title, cuisine: recipe.cuisine, recipeId, place, rating: rating || null, note: (note || "").trim().slice(0, 1500) || null,
    lesson: recipe.lesson?.name || null, people: recipe.people, nights: recipe.nights, minutes: startedAt ? Math.round((now - startedAt) / 60e3) : null,
    leftovers: leftovers?.portions || 0 }]);
  return out;
}

/** The Journal: meals cooked (newest first) and recipes written but not cooked yet. */
export function journal(events, undone = new Set()) {
  const live = events.filter(e => !undone.has(e.id));
  const recipes = new Map(live.filter(e => e.type === "recipe.saved" && e.recipe).map(e => [e.id, e]));
  const meals = live.filter(e => e.type === "meal.cooked" || e.type === "meal.logged").reverse()
    .map(e => ({ ...e, people: e.people || 1, logged: e.type === "meal.logged", recipe: recipes.get(e.recipeId)?.recipe || null }));
  const cookedIds = new Set(meals.map(m => m.recipeId).filter(Boolean));
  const cookedTitles = new Set(meals.map(m => m.title));
  const notYet = [...recipes.values()].filter(e => !cookedIds.has(e.id) && !cookedTitles.has(e.recipe.title)).reverse();
  return { meals, notYet };
}

/** For Cook again: is each stock ingredient in this kitchen now? */
export function availability(recipe, state, place) {
  const items = state.stock.get(place) || new Map();
  return (recipe.ingredients || []).map(ing => {
    if (ing.to_buy) return { ...ing, status: "buy" };
    const p = ing.product_id && state.products.get(ing.product_id);
    if (!p) return { ...ing, status: /water|ice/i.test(ing.name) ? "have" : "missing" };
    if (p.always) return { ...ing, status: "have" };
    const it = items.get(p.id);
    if (!it || isOut(it, p)) return { ...ing, status: "missing" };
    if (p.amount === "count" && (ing.use?.count || 1) > it.count) return { ...ing, status: "short", have: it.count };
    return { ...ing, status: "have" };
  });
}
