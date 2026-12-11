// The friend's notebook (docs/02 §7, docs/18 §7, D55). Pure. The cook pastes recipes and tips the friend sent;
// Haiku pulls out her "moves" (templates, swaps, rules of thumb); the cook keeps the ones that are right.
// Her name and her words are the cook's data (synced through their own Drive), never in the repo (D21).
//
// Events:  notebook.name { name }    notebook.add { title, text, recipe? }    friend.move { source, kind, text, applies_to, map_id }
//          notebook.recipe { source, recipe }   (an older entry read again as a recipe, D88)
// Removing an entry is one undo of its notebook.add: its moves go with it (D89), and undoing that brings everything back.

export const KINDS = ["template", "swap", "rule", "base", "technique"];

export const NOTE_SYSTEM = `A home cook saved recipes and tips a friend sent them. Pull out her "moves": the reusable ideas a learner can carry to other meals.
kind: template (a dish shape she riffs on, e.g. her lasagnas), swap (put this in place of that), rule (a rule of thumb, e.g. "always finish beans with something sharp"), base (how she starts dishes), technique (how she does something).
text: the move in one short sentence, in her spirit: keep her wording where you can, never invent what she didn't say. applies_to: what it's about, in a few words ("lasagna", "beans", "pasta sauces"). map_id: the matching idea from the cooking map (exactly as listed), or null.
Only moves that would suit a vegetarian (skip anything that needs meat or fish). title: a short name for what she sent. If there's nothing reusable, return no moves.
recipe: if what she sent is (or contains) a recipe, keep it whole as well: is_recipe true, name, serves (in her words, or ""), ingredients (one line each, with her amounts), steps (one line each, in her order and her wording; don't add steps she didn't give). If it's only tips, is_recipe false and the rest empty.`;
export const NOTE_SCHEMA = { type: "object", additionalProperties: false, required: ["title", "moves"], properties: {
  title: { type: "string" },
  recipe: { type: "object", additionalProperties: false, required: ["is_recipe", "name", "serves", "ingredients", "steps"], properties: {
    is_recipe: { type: "boolean" }, name: { type: "string" }, serves: { type: "string" }, ingredients: { type: "array", items: { type: "string" } }, steps: { type: "array", items: { type: "string" } } } },
  moves: { type: "array", items: { type: "object", additionalProperties: false, required: ["kind", "text", "applies_to", "map_id"], properties: {
    kind: { enum: KINDS }, text: { type: "string" }, applies_to: { type: "string" }, map_id: { anyOf: [{ type: "string" }, { type: "null" }] } } } } } };
export const noteText = (text, mapList) => `What she sent:\n"""\n${String(text).slice(0, 6000)}\n"""\n\nThe cooking map (id | name):\n${mapList.join("\n")}`;

/** Checks the moves: real kinds, short text, real map ids, vegetarian only. */
export function checkMoves(raw, map, notVegetarian) {
  const moves = [];
  for (const m of raw?.moves || []) {
    const text = String(m.text || "").trim().slice(0, 200);
    if (!text || !KINDS.includes(m.kind) || notVegetarian(text).length) continue;
    moves.push({ kind: m.kind, text, applies_to: String(m.applies_to || "").trim().slice(0, 40), map_id: map?.byId.has(m.map_id) ? m.map_id : null, keep: true });
  }
  return { title: String(raw?.title || "Something she sent").trim().slice(0, 60), moves: moves.slice(0, 12), recipe: checkHerRecipe(raw?.recipe, notVegetarian) };
}

/** Her recipe kept whole (D88). Not dropped for a non-vegetarian ingredient: the warnings are shown, and the recipe writer swaps it. */
export function checkHerRecipe(r, notVegetarian = () => []) {
  if (!r?.is_recipe) return null;
  const lines = (a, n, len) => (Array.isArray(a) ? a : []).map(x => String(x || "").trim().slice(0, len)).filter(Boolean).slice(0, n);
  const ingredients = lines(r.ingredients, 40, 160), steps = lines(r.steps, 40, 500);
  if (!ingredients.length || !steps.length) return null;
  const warnings = [...new Set(ingredients.concat(steps).flatMap(t => notVegetarian(t)))];
  return { name: String(r.name || "").trim().slice(0, 80) || "Her recipe", serves: String(r.serves || "").trim().slice(0, 40), ingredients, steps, warnings };
}

/** The notebook from the log: her name, what was added, and the moves kept. */
export function notebook(events, undone = new Set()) {
  let name = "";
  const sources = new Map(), moves = [];
  for (const e of events) {
    if (undone.has(e.id)) continue;
    if (e.type === "notebook.name") name = String(e.name || "").trim();
    if (e.type === "notebook.add") sources.set(e.id, { id: e.id, title: e.title, text: e.text || "", recipe: e.recipe || null, at: e.at, moves: [] });
    if (e.type === "notebook.recipe" && sources.has(e.source)) sources.get(e.source).recipe = e.recipe;
    if (e.type === "friend.move" && sources.has(e.source)) { const m = { id: e.id, source: e.source, kind: e.kind, text: e.text, applies_to: e.applies_to, map_id: e.map_id }; moves.push(m); sources.get(e.source).moves.push(m); }
  }
  const list = [...sources.values()].reverse();
  return { name, label: name ? `${name}'s` : "Your friend's", sources: list, recipes: list.filter(s => s.recipe), moves };
}

/** Her moves as Claude sees them, numbered so a step can point to one. */
export const moveLines = moves => moves.map((m, i) => `${i}. [${m.kind}${m.applies_to ? `, ${m.applies_to}` : ""}] ${m.text}`);

/** Her recipes as Claude sees them when choosing ideas. */
export const recipeLines = sources => sources.filter(s => s.recipe).map(s => `[her recipe] ${s.recipe.name}: ${s.recipe.ingredients.join(", ").slice(0, 300)}`);

/** An idea for the recipe writer that cooks her recipe (D88). */
export const herIdea = (src, label) => ({ title: src.recipe.name, cuisine: "her recipe", one_line: `${label} own recipe, cooked her way.`, nights: 1, to_buy: [], uses: [], her: src.recipe });
export function herText(r, label) {
  return `This is ${label} own recipe. Follow it faithfully: her ingredients, her method and her order, keeping her wording in the steps where you can (it's her dish, not yours to redesign). Adapt only where you must: amounts for the people, nights and portion size; anything not vegetarian swapped for a vegetarian version; anything not in the kitchen swapped for something that is if that keeps the dish true to her, otherwise marked to_buy; kit she uses that the cook doesn't have. Say on the step what you changed and why. Then add what the app always adds: minutes, timers, cues, why notes and a taste checkpoint.
Her recipe: ${r.name}${r.serves ? ` (serves ${r.serves})` : ""}
Ingredients:
${r.ingredients.map(i => `- ${i}`).join("\n")}
Method:
${r.steps.map((x, i) => `${i + 1}. ${x}`).join("\n")}`;
}
