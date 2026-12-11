// Make me a meal (docs/04, docs/16): cuisines and the rotation, what Claude is told, and the shapes of its replies.
// Pure. The checks on the replies are in checks.js; timings in schedule.js.
import { LOCATION_NAMES, KIT, kitchenView } from "./kitchen.js";

export const CUISINES = ["Italian", "Spanish", "French", "Greek", "Levantine", "Turkish", "North African", "Indian", "Sri Lankan", "Thai",
  "Vietnamese", "Chinese", "Korean", "Japanese", "Mexican", "Caribbean", "British", "Eastern European"];
export const MODELS = [["claude-haiku-5-5", "Haiku 5.5", "≈0.4p a meal"], ["claude-sonnet-5-5", "Sonnet 5.5", "≈5p a meal"], ["claude-opus-5-5", "Opus 5.5", "≈11p a meal"]];
export const DEFAULT_MODEL = "claude-haiku-5-5";   // cheapest first until the 3d comparison (docs/16)
const SHARES = ["all", "most", "half", "a little"];

/** Cook settings from the (synced) log. */
export function cookPrefs(events) {
  let cuisines = [...CUISINES], model = DEFAULT_MODEL, coachModel = DEFAULT_MODEL, spices = true, portion = "hearty", about = "";
  for (const e of events) {
    if (e.type === "cuisines.set" && Array.isArray(e.items) && e.items.length) cuisines = e.items.map(String);
    if (e.type === "cook.model" && MODELS.some(m => m[0] === e.model)) model = e.model;
    if (e.type === "coach.model" && MODELS.some(m => m[0] === e.model)) coachModel = e.model;
    if (e.type === "pantry.spices") spices = !!e.on;
    if (e.type === "cook.portion") { if (PORTIONS.some(p => p[0] === e.size)) portion = e.size; if (typeof e.about === "string") about = e.about.trim().slice(0, 120); }
  }
  return { cuisines, model, coachModel, spices, portion, about };
}

/** Cuisines in rotation order: never cooked first (in list order), then least recently cooked. */
export function rotation(cuisines, events) {
  const last = new Map();
  for (const e of events) if ((e.type === "meal.cooked" || e.type === "meal.logged") && e.cuisine) last.set(e.cuisine.toLowerCase(), e.at);
  return [...cuisines].map((c, i) => ({ c, i, at: last.get(c.toLowerCase()) || "" }))
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.i - b.i)).map(x => ({ cuisine: x.c, lastCooked: x.at || null }));
}

/** Does the free text name a cuisine? Then the rotation steps aside. */
export const namedCuisine = (text, cuisines) => cuisines.find(c => new RegExp(`\\b${c.replace(/ /g, "\\s+")}\\b`, "i").test(text || "")) || null;

/** The stock as Claude sees it: one line per item, ids it must quote back. */
export function stockContext(state, place, now = Date.now()) {
  const v = kitchenView(state, place, now);
  const lines = [];
  for (const [loc, rows] of Object.entries(v.byLocation)) for (const r of rows)
    lines.push(`${r.id} | ${r.name} | ${r.amount === "count" ? `${r.count} (counted)` : r.level} | ${LOCATION_NAMES[loc].toLowerCase()}${r.fresh ? " | USE SOON" : ""}${r.estimated ? " | level estimated" : ""}${r.veg === "check" ? " | check vegetarian" : ""}`);
  const always = v.always.map(r => `${r.id} | ${r.name}`);
  return { lines, always, useSoon: Object.values(v.byLocation).flat().filter(r => r.fresh).map(r => r.name), count: lines.length };
}

export const kitNames = kit => KIT.filter(([k]) => kit.includes(k)).map(([, l]) => l);

const COOK = `The cook is vegetarian (eggs and dairy are fine; no meat, fish, seafood, gelatine, lard, suet, fish sauce, anchovies, oyster sauce, shrimp paste, bonito or dashi made from fish, meat or fish stock; and no cheese made with animal rennet: Parmesan, Grana Padano and Pecorino are out unless the stock list says it's a vegetarian version, so use "vegetarian Italian-style hard cheese" instead).
They cook in a UK kitchen and are learning to cook by intuition, not just by following steps.
Units: metric, oven temperatures in °C for a FAN oven, hob heat as a GAS flame (low, medium, high). British English.
Every meal must be a proper plate a good home cook would be proud to serve: a protein, a starch or grain, AND at least one or two vegetables or a salad (not just a starch and a block of protein); some colour and freshness; a sauce, dressing or something sharp to bring it together. Portions are generous and filling (see the portion size below), multiplied by people and nights.`;

// Portion sizes (D87). The cook picks one; an optional "about you" line (their own data, never in the repo) helps too.
export const PORTIONS = [["normal", "Normal", 650, 25], ["hearty", "Hearty", 850, 32], ["big", "Big appetite", 1000, 40]];
export function portionLine(prefs) {
  const p = PORTIONS.find(x => x[0] === prefs.portion) || PORTIONS[1];
  return `Portion size for this cook: ${p[1].toLowerCase()} (about ${p[2]} kcal and ${p[3]} g protein for one main portion)${prefs.about ? `; about them: ${String(prefs.about).slice(0, 120)}` : ""}.`;
}

/** What the cook has said about recent meals, for the next ideas and recipes to take into account (D85). */
export function feedbackLines(events, limit = 8) {
  const out = [];
  for (const e of [...events].reverse()) {
    if ((e.type === "meal.cooked" || e.type === "meal.logged") && (e.note || (e.rating && e.rating <= 3)))
      out.push(`${e.rating ? "★".repeat(e.rating) + " " : ""}${e.title}: "${String(e.note || "no comment").slice(0, 300)}"`);
    if (e.type === "chat.msg" && e.role === "cook" && e.text.length > 20) out.push(`(in a chat) "${String(e.text).slice(0, 200)}"`);
    if (out.length >= limit) break;
  }
  return out;
}

/** May a meal ask for something to buy? Never on cheap; on rich, one special thing; otherwise only when the kitchen is
 * running low (fewer than LOW_STOCK items). The cook asked for this: "a to-buy option only when my stocks are low". */
export const LOW_STOCK = 8;
// Something to buy only when the kitchen is genuinely low, or the cook asks for it ("going shopping"); never just for Rich (D90).
export const ASKS_TO_BUY = /\b(shop|shopping|buy|to the shops|aldi|supermarket|pick up)\b/i;
export const allowsBuying = (opts, stock) => opts.cheap !== "cheap" && ((stock?.count ?? 0) < LOW_STOCK || ASKS_TO_BUY.test(opts.text || ""));

/** The request for three ideas. */
export function ideasRequest({ stock, kit, opts, cuisines, recent, teach = null, friend = [], feedback = [] }) {
  const system = `You suggest meals for CupboardCalc, a kitchen app. ${COOK}
Suggest exactly three different meals that can be made from the cook's stock plus their always-there basics.
${!allowsBuying(opts, stock) ? "Use only what's listed: nothing to buy." : ASKS_TO_BUY.test(opts.text || "") ? "The cook is going shopping, so you may add at most one or two things to buy if they make the dish." : "The kitchen is running low, so you may add at most one thing to buy, and only if it really matters."}
${opts.soon === false ? "" : "Favour items marked USE SOON. "}Prefer frozen or ready-made items the cook already has over making the same thing from scratch. Each idea must be clearly different (cuisine, method or main ingredient). Don't repeat the recent meals.
uses: the stock ids (from the list, exactly) the meal relies on. to_buy: plain names of anything not in stock.
lesson_id: the one idea from the cooking map the meal teaches, chosen from "Ready to learn" where the meal suits one, else from "To practise" (use the id exactly). lesson: that idea's name in a few words.`;
  const ask = [];
  if (opts.quick) ask.push("quick: 30 minutes or less in total");
  if (opts.light) ask.push("light: more vegetables, less cheese, cream and oil");
  if (opts.protein) ask.push("high protein: at least 30 g a portion (eggs, pulses, tofu, dairy, seitan)");
  const text = `Kitchen stock (id | name | amount | where | notes):
${stock.lines.join("\n") || "(nothing listed)"}

Always there (assume available): ${stock.always.map(l => l.split(" | ")[1]).join(", ") || "salt, pepper, oil"}${opts.spices ? "; also any common dried herb or spice (the cook has plenty)" : ""}
Kit: ${kitNames(kit).join(", ")}. Nothing else (no blender unless listed).
People: ${opts.people}. Nights: ${opts.nights === "auto" ? "your choice, 1 to 3, depending on what keeps well and how much stock there is" : opts.nights}.
${ask.length ? `Wishes: ${ask.join("; ")}.` : ""}
${opts.portionLine || ""}
${opts.text ? `The cook says: "${opts.text}"` : ""}
Cuisines: ${cuisines.length === 1 ? `all three ideas in ${cuisines[0]} style` : `idea 1 ${cuisines[0]}, idea 2 ${cuisines[1]}, idea 3 ${cuisines[2]}`}.
Recently cooked (don't repeat): ${recent.join("; ") || "nothing yet"}.${teach ? `
Ready to learn (ideas the cook hasn't met, groundwork done): ${teach.ready.map(e => `${e.id} (${e.name})`).join("; ") || "none"}.
To practise: ${teach.practise.map(e => `${e.id} (${e.name})`).join("; ") || "none"}.` : ""}${feedback.length ? `
What the cook said about recent meals (take it seriously; don't repeat what they disliked):
${feedback.join("\n")}` : ""}${friend.length ? `
A friend who cooks by intuition taught the cook these moves; an idea may riff on one where it fits:
${friend.join("\n")}` : ""}`;
  return { system, text };
}

const nul = t => ({ anyOf: [{ type: t }, { type: "null" }] });
export const IDEAS_SCHEMA = { type: "object", additionalProperties: false, required: ["ideas"], properties: { ideas: { type: "array", items: {
  type: "object", additionalProperties: false, required: ["title", "cuisine", "minutes", "nights", "one_line", "uses", "to_buy", "lesson_id", "lesson"],
  properties: { title: { type: "string" }, cuisine: { type: "string" }, minutes: { type: "integer" }, nights: { type: "integer" }, one_line: { type: "string" },
    uses: { type: "array", items: { type: "string" } }, to_buy: { type: "array", items: { type: "string" } }, lesson_id: { type: "string" }, lesson: { type: "string" } } } } } };

/** The request for one full recipe. */
export function recipeRequest({ idea, stock, kit, opts, mapList = null, met = [], friend = [], named = [], feedback = [] }) {
  const system = `You write recipes for CupboardCalc, a kitchen app that teaches cooking. ${COOK}
Write the full recipe for the chosen idea, cooked from the cook's stock plus always-there basics${!allowsBuying(opts, stock) && !(idea.to_buy || []).length && !idea.her ? " only (nothing to buy)" : " (anything else must be marked to_buy)"}.

Ingredients: one line per ingredient. product_id is the stock id exactly as listed. How much of the stock item goes: for a counted item, a whole use_count; otherwise use_share: "all", "most", "half" or "a little". amount is what the cook measures, in words ("1 tin", "200 g", "2 tbsp").

Ready-made first: if the stock has a frozen or ready-made version of something the recipe needs (crispy potato slices, chips, roast veg, pre-chopped onion, cooked rice), use it instead of making it from scratch, unless the lesson is about that very technique; a step says which you chose.
Steps: short, in the order to start them; each does one thing. minutes is how long it takes (a whole or half number). kind: "active" if the cook is busy, "waiting" if it cooks by itself (simmer, bake, rest). after lists the ids of steps that must finish first: steps without that dependency run alongside, so the cook does things in parallel (chop while it simmers). Every waiting step over 2 minutes has a timer (timer_minutes, timer_label). Add a cue (cue_text, cue_lead) where something must be started ahead: preheat the oven, put the kettle on, put a pan of water on to boil ("Put the kettle on now: you'll need boiling water in 4 minutes"), with cue_lead minutes before the step that needs it.
Teaching: lesson_name names one idea the meal teaches (lesson_map_id: ${idea.lesson_id ? `use ${idea.lesson_id}` : "its id on the cooking map"}) and lesson_why says why in a sentence. A step that shows a cooking idea gets a why of one or two plain sentences and that idea's map_id (not every step; "" otherwise). Include at least one taste checkpoint: taste, change one thing (salt, acid, heat, sweetness), taste again, and what to notice; give it a "What changed?" question with three short options (one right, two plausible) and the index of the right one.
${named.length ? `Fading help: the cook already knows these ideas well (${named.join(", ")}). Where a step does one of them, write the step as just its name and outcome ("Make a soffritto: soft and sweet, about 10 minutes"), set map_id to it, and put the full sub-steps in detail (a short list) for if they need them. All other steps: detail is [].` : "detail is [] on every step."}
${met.length ? `Predict first: on one or two steps that show an idea the cook has already met (${met.join(", ")}), add predict_q: a question asked before the step is shown ("The sauce tastes flat: what does it need?"), three short predict_options and predict_answer. Otherwise predict_q is "".` : "predict_q is \"\" on every step (the cook hasn't met any ideas yet)."} map_ids: every idea from the cooking map the recipe uses. If it follows a template from the map, slots says what fills each of that template's slots (template id, slot name exactly as listed, and what fills it in a few words); otherwise slots is empty.
${opts.nights > 1 || opts.nights === "auto" ? "If it covers more than one night, give storage_where, storage_days and storage_reheat." : ""}
${FIELD_GUIDE}
${opts.portionLine || ""}
Quantities for ${opts.people} ${opts.people === 1 ? "person" : "people"} × ${opts.nights === "auto" ? "the nights you chose" : `${opts.nights} night${opts.nights > 1 ? "s" : ""}`}.${opts.quick ? " Total time 30 minutes or less." : ""}`;
  const text = `${idea.herText ? idea.herText + "\n\n" : ""}The idea: ${idea.title} (${idea.cuisine}). ${idea.one_line}${idea.to_buy?.length ? ` To buy: ${idea.to_buy.join(", ")}.` : ""}
Kitchen stock (id | name | amount | where | notes):
${stock.lines.join("\n")}
Always there (assume available; quote their ids): ${stock.always.join("; ")}${opts.spices ? `
Also assume any common dried herb or spice is available (the cook has plenty): use it freely with product_id "" and to_buy false. Fresh herbs only if they're in the stock list.` : ""}
Kit: ${kitNames(kit).join(", ")}. Nothing else.
${opts.text ? `The cook said: "${opts.text}"` : ""}${feedback.length ? `
What the cook said about recent meals (take it seriously):
${feedback.join("\n")}` : ""}${friend.length ? `
A friend who cooks by intuition taught the cook these moves. Use them where they genuinely fit; on a step that follows one, set friend to its number, otherwise -1:
${friend.join("\n")}` : ""}${mapList ? `
The cooking map (id | name | slots):
${mapList.join("\n")}` : ""}`;
  return { system, text };
}

// The recipe reply is FLAT on purpose: every optional part is a plain field with an empty value ("" / 0 / -1 / [])
// instead of a nested "object or null". Nested optional parts made the structured-output grammar too large for the
// API ("The compiled grammar is too large", seen 2026-12-12). fromFlat() turns the reply into the shape the rest of
// the app uses (checks, cooking screen, Journal), so nothing else knows about this.
const STR = { type: "string" }, NUM = { type: "number" }, INT = { type: "integer" }, STRS = { type: "array", items: STR };
const STEP = { type: "object", additionalProperties: false,
  required: ["id", "text", "minutes", "kind", "after", "timer_minutes", "timer_label", "cue_text", "cue_lead", "why", "map_id", "taste_do", "taste_notice", "taste_options", "taste_answer", "predict_q", "predict_options", "predict_answer", "friend", "detail"],
  properties: { id: STR, text: STR, minutes: NUM, kind: { enum: ["active", "waiting"] }, after: STRS, timer_minutes: NUM, timer_label: STR, cue_text: STR, cue_lead: NUM,
    why: STR, map_id: STR, taste_do: STR, taste_notice: STR, taste_options: STRS, taste_answer: INT, predict_q: STR, predict_options: STRS, predict_answer: INT, friend: INT, detail: STRS } };
export const RECIPE_SCHEMA = { type: "object", additionalProperties: false,
  required: ["title", "cuisine", "people", "nights", "total_minutes", "lesson_name", "lesson_why", "lesson_map_id", "storage_where", "storage_days", "storage_reheat", "ingredients", "steps", "map_ids", "slots"],
  properties: {
    title: STR, cuisine: STR, people: INT, nights: INT, total_minutes: INT, lesson_name: STR, lesson_why: STR, lesson_map_id: STR, storage_where: STR, storage_days: INT, storage_reheat: STR,
    ingredients: { type: "array", items: { type: "object", additionalProperties: false, required: ["product_id", "name", "amount", "use_count", "use_share", "to_buy"],
      properties: { product_id: STR, name: STR, amount: STR, use_count: INT, use_share: { enum: [...SHARES, "none"] }, to_buy: { type: "boolean" } } } },
    steps: { type: "array", items: STEP }, map_ids: STRS,
    slots: { type: "array", items: { type: "object", additionalProperties: false, required: ["template", "slot", "with"], properties: { template: STR, slot: STR, with: STR } } },
  } };
export const FIELD_GUIDE = `Fields: where something doesn't apply, give an empty value, never leave it out: "" for text, 0 for a number, -1 for an index, [] for a list. product_id "" for water or anything to buy. use_count (a whole number, for counted items, else -1) and use_share ("all", "most", "half", "a little", or "none" for counted items). timer_minutes and timer_label for a timer (0 and "" if none). cue_text and cue_lead (minutes ahead) for a cue. taste_do, taste_notice, taste_options and taste_answer (the right option's index) for a taste checkpoint. predict_q, predict_options and predict_answer for predict-first. friend: the number of the friend's move the step follows, or -1. detail: sub-steps for fading help, else []. storage_where, storage_days, storage_reheat for keeping it ("", 0, "" if eaten the same night).`;

const nz = v => (v === "" || v == null ? null : v);
/** The flat reply → the shape the app uses. Leaves an already-nested recipe alone. */
export function fromFlat(r) {
  if (!r || typeof r !== "object" || r.lesson) return r;
  const q = (options, answer) => ({ options: Array.isArray(options) ? options : [], answer: Number.isInteger(answer) ? answer : -1 });
  return {
    title: r.title, cuisine: r.cuisine, people: r.people, nights: r.nights, total_minutes: r.total_minutes,
    lesson: { name: r.lesson_name, why: r.lesson_why, map_id: r.lesson_map_id },
    storage: r.storage_where || r.storage_days ? { where: r.storage_where || "fridge", days: r.storage_days || 2, reheat: r.storage_reheat || "" } : null,
    ingredients: (r.ingredients || []).map(i => ({ product_id: nz(i.product_id), name: i.name, amount: i.amount, to_buy: !!i.to_buy,
      use: { count: Number.isInteger(i.use_count) && i.use_count >= 0 ? i.use_count : null, share: i.use_share && i.use_share !== "none" ? i.use_share : null } })),
    steps: (r.steps || []).map(st => ({ id: st.id, text: st.text, minutes: st.minutes, kind: st.kind, after: st.after || [],
      timer: st.timer_minutes > 0 ? { minutes: st.timer_minutes, label: st.timer_label || "" } : null,
      cue: st.cue_text ? { text: st.cue_text, lead_minutes: st.cue_lead || 0 } : null,
      why: nz(st.why), map_id: nz(st.map_id),
      taste: st.taste_do ? { do: st.taste_do, notice: st.taste_notice || "", ...q(st.taste_options, st.taste_answer) } : null,
      predict: st.predict_q ? { question: st.predict_q, ...q(st.predict_options, st.predict_answer) } : null,
      friend: Number.isInteger(st.friend) && st.friend >= 0 ? st.friend : null,
      detail: Array.isArray(st.detail) && st.detail.length ? st.detail : null })),
    map_ids: r.map_ids || [], slots: r.slots || [],
  };
}

/** Estimates for the cap check (docs/05 §4). */
export const IDEAS_EST = { textTokens: 3000, maxOut: 3000 };
export const RECIPE_EST = { textTokens: 4000, maxOut: 12000 };
