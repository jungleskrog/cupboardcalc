// Easy upkeep (docs/17): "I cooked…", the shopping list and "inspire me". Pure.
import { LEVELS, isOut, setLevel, setCount } from "./kitchen.js";
import { notVegetarian } from "./checks.js";

// ---- "I cooked…" ----
export const COOKED_SYSTEM = `You keep a vegetarian cook's kitchen stock up to date. They cooked a meal without the app and describe it in one line.
From the stock list, give the new amount of each item they used: for a counted item, the new count; for any other item, the new level (full, some, low or out). Only items they used. Use the ids exactly as listed. Mark sure false when you're guessing how much (for example "a load of feta"). Also give the meal a short name and its cuisine (or null).`;
export function cookedRequest(text, stockLines) {
  return { system: COOKED_SYSTEM, text: `Stock (id | name | amount | where):\n${stockLines.join("\n")}\n\nThey said: "${String(text).slice(0, 300)}"` };
}
export const COOKED_SCHEMA = { type: "object", additionalProperties: false, required: ["title", "cuisine", "changes"], properties: {
  title: { type: "string" }, cuisine: { anyOf: [{ type: "string" }, { type: "null" }] },
  changes: { type: "array", items: { type: "object", additionalProperties: false, required: ["product_id", "count", "level", "sure"], properties: {
    product_id: { type: "string" }, count: { anyOf: [{ type: "integer" }, { type: "null" }] }, level: { anyOf: [{ enum: LEVELS }, { type: "null" }] }, sure: { type: "boolean" } } } } } };

/** Checks Claude's proposal against the kitchen: real items only, amounts that make sense, nothing that isn't a change. */
export function checkCooked(raw, state, place) {
  const items = state.stock.get(place) || new Map();
  const rows = [], seen = new Set();
  for (const c of raw?.changes || []) {
    const p = state.products.get(c.product_id), it = items.get(c.product_id);
    if (!p || !it || isOut(it, p) || seen.has(p.id)) continue;
    seen.add(p.id);
    if (p.amount === "count") {
      const to = Number.isInteger(c.count) ? Math.max(0, Math.min(it.count, c.count)) : Math.max(0, it.count - 1);
      if (to !== it.count) rows.push({ id: p.id, name: p.name, amount: "count", from: it.count, to, sure: !!c.sure, keep: true });
    } else {
      const to = LEVELS.includes(c.level) ? c.level : LEVELS[Math.min(3, LEVELS.indexOf(it.level) + 1)];
      if (LEVELS.indexOf(to) > LEVELS.indexOf(it.level)) rows.push({ id: p.id, name: p.name, amount: "level", from: it.level, to, sure: !!c.sure, keep: true });
    }
  }
  return { title: String(raw?.title || "A meal").slice(0, 80), cuisine: raw?.cuisine ? String(raw.cuisine).slice(0, 30) : null, rows };
}

/** Rows for doing it by hand (no AI): every item in this kitchen, unchanged until the cook changes it. */
export function handRows(state, place) {
  const items = state.stock.get(place) || new Map(), rows = [];
  for (const [id, it] of items) {
    const p = state.products.get(id);
    if (!p || p.always || isOut(it, p)) continue;
    rows.push(p.amount === "count" ? { id, name: p.name, amount: "count", from: it.count, to: it.count, keep: true } : { id, name: p.name, amount: "level", from: it.level, to: it.level, keep: true });
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

/** The events: changed rows the cook kept, and the meal for the Journal and the rotation. */
export function cookedEvents({ rows, title, cuisine, text, place }) {
  const out = rows.filter(r => r.keep && r.to !== r.from).map(r => (r.amount === "count" ? setCount(place, r.id, r.to) : setLevel(place, r.id, r.to)));
  out.push(["meal.logged", { title: String(title || "A meal").slice(0, 80), cuisine: cuisine || null, note: String(text || "").slice(0, 300) || null, place }]);
  return out;
}

// ---- the shopping list ----
/**
 * Built by itself from the kitchen (low and out items; always-there items once they've run out) plus things added by
 * hand or from a recipe. Ticking something off (shop.done) hides it until its stock changes again.
 */
export function shoppingList(state, events, place) {
  const done = new Map();
  for (const e of events) if (e.type === "shop.done" && !state.undone.has(e.id)) done.set(e.key, e.at);
  const list = [];
  for (const [id, it] of state.stock.get(place) || new Map()) {
    const p = state.products.get(id);
    if (!p) continue;
    const out = isOut(it, p), low = p.amount !== "count" && it.level === "low";
    if (!out && !low) continue;
    const key = `p:${id}`;
    if (done.has(key) && done.get(key) >= it.updatedAt) continue;
    list.push({ key, name: p.name, why: out ? (p.always ? "ran out" : "out") : "low" });
  }
  for (const e of events) {
    if (e.type !== "shop.add" || state.undone.has(e.id)) continue;
    const key = `m:${e.id}`;
    if (done.has(key)) continue;
    list.push({ key, name: e.name, why: e.from ? `for ${e.from}` : e.why || "added" });
  }
  const order = { "ran out": 0, out: 1, low: 2 };
  return list.sort((a, b) => (order[a.why] ?? 3) - (order[b.why] ?? 3) || a.name.localeCompare(b.name));
}

// ---- inspire me ----
export const INSPIRE_SYSTEM = `You help a vegetarian cook in the UK (no meat, fish, gelatine or animal-rennet cheese) shop at Aldi with curiosity.
Suggest two ingredients they don't have that Aldi UK usually sells, each one a bit unusual (not a staple they'd buy anyway), that would open up good new meals with what's already in their kitchen. For each: the ingredient, one sentence on why, and two meals it would make possible with their stock.`;
export const INSPIRE_SCHEMA = { type: "object", additionalProperties: false, required: ["ideas"], properties: { ideas: { type: "array", items: {
  type: "object", additionalProperties: false, required: ["ingredient", "why", "meals"], properties: { ingredient: { type: "string" }, why: { type: "string" }, meals: { type: "array", items: { type: "string" } } } } } } };
export function checkInspire(raw, state) {
  const have = new Set([...state.products.values()].map(p => p.name.toLowerCase()));
  return (raw?.ideas || []).filter(i => i.ingredient && !notVegetarian(`${i.ingredient} ${(i.meals || []).join(" ")}`).length && !have.has(String(i.ingredient).toLowerCase()))
    .slice(0, 2).map(i => ({ ingredient: String(i.ingredient).slice(0, 50), why: String(i.why || "").slice(0, 200), meals: (i.meals || []).slice(0, 2).map(m => String(m).slice(0, 80)) }));
}
