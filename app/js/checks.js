// Checks on everything Claude proposes for cooking, before the cook sees it (docs/04 §4; the quality bar: the AI
// proposes, the app validates). Pure. Small slips are fixed here; real problems are listed so the call can be retried
// once with them, then shown honestly.
import { normalName } from "./kitchen.js";
import { schedule } from "./schedule.js";
import { isSpice } from "./foods.js";

// ---- vegetarian (D2, D11) ----
const NOT_VEG = ["beef", "pork", "chicken", "lamb", "mutton", "veal", "turkey", "duck", "goose", "venison", "rabbit", "bacon", "ham", "gammon", "prosciutto",
  "pancetta", "chorizo", "salami", "pepperoni", "nduja", "sausages?", "meatballs?", "steak", "mince(?=\\s*\\(?(?:beef|lamb|pork)\\b)", "fish", "salmon", "tuna", "cod", "haddock",
  "mackerel", "sardines?", "anchov(?:y|ies)", "prawns?", "shrimps?", "crab", "lobster", "mussels?", "clams?", "oysters?(?!\\s+mushrooms?)", "squid", "calamari",
  "scallops?", "gelatine?", "lard", "suet", "dripping", "worcestershire", "bonito", "katsuobushi", "dashi", "parmesan", "parmigiano", "grana\\s+padano",
  "pecorino", "chicken\\s+stock", "beef\\s+stock", "fish\\s+sauce", "oyster\\s+sauce", "shrimp\\s+paste"];
const NOT_VEG_RE = new RegExp(`\\b(${NOT_VEG.join("|")})\\b`, "gi");
const QUALIFIER = /\b(vegetarian|vegan|veggie|meat[- ]?free|plant[- ]?based|vegetable|kombu|shiitake|mushroom|quorn|tofu|soya|soy)\b[\w\s,'-]{0,25}$/i;

/** Words in `text` that aren't vegetarian, unless qualified ("vegetarian chorizo", "kombu dashi") or allowed. */
export function notVegetarian(text, allowed = new Set()) {
  const found = [];
  for (const m of String(text || "").matchAll(NOT_VEG_RE)) {
    const word = m[1].toLowerCase();
    if (allowed.has(normalName(word))) continue;
    if (QUALIFIER.test(text.slice(Math.max(0, m.index - 40), m.index))) continue;
    found.push(word);
  }
  return found;
}

/** Words the cook's own stock makes fine (a product they stocked called "Sausages" is theirs, and vegetarian). */
function allowedFromStock(state, ids) {
  const allowed = new Set();
  for (const id of ids) {
    const p = state.products.get(id);
    if (p && p.veg !== "no") for (const m of p.name.matchAll(NOT_VEG_RE)) allowed.add(normalName(m[1]));
  }
  return allowed;
}

// ---- kit ----
const NEEDS = [["blender", /\b(blender|liquidi[sz]e|blitz(?:ed|ing)?|smoothie)\b/i], ["stick-blender", /\b(stick|hand|immersion)\s+blender\b/i],
  ["food-processor", /\bfood\s+processor\b/i], ["microwave", /\bmicrowave/i], ["slow-cooker", /\bslow\s+cooker\b/i],
  ["air-fryer", /\bair[- ]?fryer\b/i], ["rice-cooker", /\brice\s+cooker\b/i], ["fan-oven", /\b(oven|bake|roast|grill)\w*\b/i], ["gas-hob", /\b(hob|saucepan|frying\s+pan|wok|simmer|boil)\w*\b/i]];
export function missingKit(text, kit) {
  const has = new Set(kit);
  if (has.has("stick-blender") || has.has("food-processor")) has.add("blender");   // either does a blender's job here
  return NEEDS.filter(([k, re]) => !has.has(k) && re.test(text)).map(([k]) => k);
}

// ---- stock ----
function stockOf(state, place) {
  const items = state.stock.get(place) || new Map();
  const has = new Map();
  for (const [pid, it] of items) {
    const p = state.products.get(pid);
    if (!p) continue;
    const out = p.amount === "count" ? it.count <= 0 : it.level === "out";
    if (!out) has.set(pid, { p, count: it.count, level: it.level });
  }
  return has;
}

/** Three ideas: keep the good ones, drop the rest. */
export function checkIdeas(raw, { state, place, opts, map = null, allowBuy = opts.cheap !== "cheap" }) {
  const has = stockOf(state, place);
  const problems = [], ideas = [];
  for (const i of (raw?.ideas || []).slice(0, 3)) {
    const uses = (i.uses || []).filter(id => has.has(id));
    const allowed = allowedFromStock(state, uses);
    const bad = notVegetarian(`${i.title} ${i.one_line}`, allowed);
    if (bad.length) { problems.push(`"${i.title}" isn't vegetarian (${bad.join(", ")}).`); continue; }
    if (opts.quick && i.minutes > 33) { problems.push(`"${i.title}" takes ${i.minutes} minutes; quick means 30 or less.`); continue; }
    if (!allowBuy && (i.to_buy || []).length) { problems.push(`"${i.title}" needs something to buy, but the kitchen has plenty: use only what's there.`); continue; }
    ideas.push({ title: String(i.title).slice(0, 90), cuisine: String(i.cuisine || "").slice(0, 30), minutes: Math.max(5, Math.min(600, +i.minutes || 30)),
      nights: Math.max(1, Math.min(3, +i.nights || 1)), one_line: String(i.one_line || "").slice(0, 200), uses, to_buy: (i.to_buy || []).map(String).slice(0, 3),
      lesson: String(i.lesson || "").slice(0, 60), lesson_id: map && map.byId.has(i.lesson_id) ? i.lesson_id : null });
  }
  if (!ideas.length) problems.push("No usable ideas.");
  return { ideas, problems };
}

/** One recipe: fixes small slips, lists real problems. */
export function checkRecipe(raw, { state, place, opts, kit, map = null, friend = [] }) {
  const problems = [], notes = [];
  const r = structuredClone(raw || {});
  const has = stockOf(state, place);
  const always = new Map([...state.products.values()].filter(p => p.always).map(p => [normalName(p.name), p]));
  const byName = new Map([...has.values()].map(({ p }) => [normalName(p.name), p]));

  if (!Array.isArray(r.ingredients) || r.ingredients.length < 2) problems.push("The recipe needs its ingredients.");
  if (!Array.isArray(r.steps) || r.steps.length < 2) problems.push("The recipe needs its steps.");
  if (problems.length) return { recipe: r, problems, notes };

  // ingredients: ids that exist, in stock (or always there, or to buy), counts within what's there
  for (const ing of r.ingredients) {
    let id = ing.product_id;
    if (id && !state.products.has(id)) id = null;
    if (!id) { const p = byName.get(normalName(ing.name)) || always.get(normalName(ing.name)); if (p) id = p.id; }
    ing.product_id = id;
    if (id && has.has(id)) {
      const { p, count } = has.get(id);
      if (p.amount === "count" && ing.use?.count > count) problems.push(`${p.name}: uses ${ing.use.count} but there ${count === 1 ? "is" : "are"} only ${count}.`);
      if (p.veg === "check") notes.push(`Check your ${p.name} is vegetarian (rennet).`);
      ing.to_buy = false;
    } else if (id && state.products.get(id)?.always) {
      ing.to_buy = false;
    } else if (opts.spices && isSpice(ing.name)) {
      ing.to_buy = false; ing.pantry = true;   // a common dried herb or spice: assumed (D77)
    } else if (!ing.to_buy && !/^(water|boiling water|ice|hot water)$/i.test(String(ing.name).trim())) {
      problems.push(`${ing.name} isn't in this kitchen: use what's there or mark it to buy.`);
    }
    if (ing.to_buy && opts.cheap === "cheap") problems.push(`${ing.name} would need buying, but the cook chose cheap.`);
  }

  // vegetarian, everywhere
  const allowed = allowedFromStock(state, r.ingredients.map(i => i.product_id).filter(Boolean));
  const bad = [...new Set(r.ingredients.flatMap(i => notVegetarian(i.name, allowed)).concat(r.steps.flatMap(s => notVegetarian(s.text, allowed))))];
  if (bad.length) problems.push(`Not vegetarian: ${bad.join(", ")}.`);

  // kit
  const missing = [...new Set(r.steps.flatMap(s => missingKit(s.text, kit)))];
  if (missing.length) problems.push(`Uses kit the cook doesn't have: ${missing.join(", ")}.`);

  // steps: ids, timers, order, time
  const ids = new Set();
  r.steps.forEach((s, i) => {
    s.id = String(s.id || `s${i + 1}`);
    if (ids.has(s.id)) s.id = `${s.id}-${i + 1}`;
    ids.add(s.id);
    s.minutes = Math.round((+s.minutes || 0) * 2) / 2;
    if (s.minutes <= 0) problems.push(`Step ${i + 1} has no time.`);
    s.after = (s.after || []).map(String);
    if (s.kind === "waiting" && s.minutes > 2 && !s.timer) s.timer = { minutes: s.minutes, label: String(s.text).split(/[,.;:]/)[0].split(" ").slice(0, 4).join(" ") };
  });
  try {
    const sch = schedule(r.steps);
    r.total_minutes = Math.round(sch.total);
    if (opts.quick && sch.total > 33) problems.push(`It takes ${Math.round(sch.total)} minutes; quick means 30 or less.`);
  } catch (e) { problems.push(e.message); }

  // portions, teaching
  if (opts.people && r.people !== opts.people) problems.push(`It's for ${r.people}; the cook asked for ${opts.people}.`);
  if (opts.nights !== "auto" && r.nights !== opts.nights) problems.push(`It covers ${r.nights} night(s); the cook asked for ${opts.nights}.`);
  r.nights = Math.max(1, Math.min(3, +r.nights || 1));
  if (r.nights > 1 && !r.storage) problems.push("It covers more than one night but has no storage note.");
  if (!r.steps.some(s => s.taste)) problems.push("No taste checkpoint.");
  if (!r.lesson?.name) problems.push("No lesson named.");
  // questions (docs/18 §2): a malformed "what changed?" or predict question is dropped, never shown half-made
  const okQ = q => q && Array.isArray(q.options) && q.options.length >= 2 && q.options.length <= 4 && q.options.every(o => String(o).trim()) && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length;
  for (const st of r.steps) {
    if (st.taste && !okQ(st.taste)) { st.taste.options = null; st.taste.answer = null; }
    if (st.predict && (!okQ(st.predict) || !st.predict.question)) st.predict = null;
    if (st.predict) st.predict.options = st.predict.options.map(o => String(o).slice(0, 80));
  }
  // fading help (docs/18 §3): sub-steps behind a tap are a short list of strings, or nothing
  for (const st of r.steps) st.detail = Array.isArray(st.detail) && st.detail.length && st.detail.every(x => typeof x === "string" && x.trim()) ? st.detail.slice(0, 8).map(x => x.slice(0, 200)) : null;
  // the friend's moves (docs/18 §7): a step points at one by number, or at nothing; the move is copied in, so later
  // changes to the notebook don't alter a saved recipe
  for (const st of r.steps) st.friend = Number.isInteger(st.friend) && friend[st.friend] ? { text: friend[st.friend].text, kind: friend[st.friend].kind } : null;
  // the cooking map (docs/18 §2): ids must be real; the lesson's is required, others that aren't on the map are dropped
  if (map) {
    if (!map.byId.has(r.lesson?.map_id)) problems.push(`The lesson's map_id "${r.lesson?.map_id}" isn't on the cooking map: use one of the ids listed.`);
    r.map_ids = [...new Set([...(r.map_ids || []), r.lesson?.map_id].filter(id => map.byId.has(id)))];
    for (const st of r.steps) if (st.map_id && !map.byId.has(st.map_id)) st.map_id = null;
    r.slots = (r.slots || []).filter(x => map.byId.get(x.template)?.slots?.includes(x.slot) && x.with).map(x => ({ template: x.template, slot: x.slot, with: String(x.with).slice(0, 60) }));
  }
  return { recipe: r, problems, notes: [...new Set(notes)] };
}

/** The follow-up message for one retry. */
export const retryText = problems => `That recipe can't be used yet. Please fix these and send the whole recipe again:\n- ${problems.join("\n- ")}`;
