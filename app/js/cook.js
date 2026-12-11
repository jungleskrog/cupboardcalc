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
  let cuisines = [...CUISINES], model = DEFAULT_MODEL, coachModel = DEFAULT_MODEL;
  for (const e of events) {
    if (e.type === "cuisines.set" && Array.isArray(e.items) && e.items.length) cuisines = e.items.map(String);
    if (e.type === "cook.model" && MODELS.some(m => m[0] === e.model)) model = e.model;
    if (e.type === "coach.model" && MODELS.some(m => m[0] === e.model)) coachModel = e.model;
  }
  return { cuisines, model, coachModel };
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
    lines.push(`${r.id} | ${r.name} | ${r.amount === "count" ? `${r.count} (counted)` : r.level} | ${LOCATION_NAMES[loc].toLowerCase()}${r.fresh ? " | USE SOON" : ""}${r.veg === "check" ? " | check vegetarian" : ""}`);
  const always = v.always.map(r => `${r.id} | ${r.name}`);
  return { lines, always, useSoon: Object.values(v.byLocation).flat().filter(r => r.fresh).map(r => r.name), count: lines.length };
}

export const kitNames = kit => KIT.filter(([k]) => kit.includes(k)).map(([, l]) => l);

const COOK = `The cook is vegetarian (eggs and dairy are fine; no meat, fish, seafood, gelatine, lard, suet, fish sauce, anchovies, oyster sauce, shrimp paste, bonito or dashi made from fish, meat or fish stock; and no cheese made with animal rennet: Parmesan, Grana Padano and Pecorino are out unless the stock list says it's a vegetarian version, so use "vegetarian Italian-style hard cheese" instead).
They cook in a UK kitchen and are learning to cook by intuition, not just by following steps.
Units: metric, oven temperatures in °C for a FAN oven, hob heat as a GAS flame (low, medium, high). British English.`;

/** The request for three ideas. */
export function ideasRequest({ stock, kit, opts, cuisines, recent, teach = null, friend = [] }) {
  const system = `You suggest meals for CupboardCalc, a kitchen app. ${COOK}
Suggest exactly three different meals that can be made from the cook's stock plus their always-there basics.
${opts.cheap === "cheap" ? "Use only what's listed: nothing to buy." : opts.cheap === "rich" ? "You may add at most one or two things to buy if they make the dish special." : "You may add at most one thing to buy, and only if it really matters."}
${opts.soon === false ? "" : "Favour items marked USE SOON. "}Each idea must be clearly different (cuisine, method or main ingredient). Don't repeat the recent meals.
uses: the stock ids (from the list, exactly) the meal relies on. to_buy: plain names of anything not in stock.
lesson_id: the one idea from the cooking map the meal teaches, chosen from "Ready to learn" where the meal suits one, else from "To practise" (use the id exactly). lesson: that idea's name in a few words.`;
  const ask = [];
  if (opts.quick) ask.push("quick: 30 minutes or less in total");
  if (opts.light) ask.push("light: more vegetables, less cheese, cream and oil");
  if (opts.protein) ask.push("high protein: at least 30 g a portion (eggs, pulses, tofu, dairy, seitan)");
  const text = `Kitchen stock (id | name | amount | where | notes):
${stock.lines.join("\n") || "(nothing listed)"}

Always there (assume available): ${stock.always.map(l => l.split(" | ")[1]).join(", ") || "salt, pepper, oil"}
Kit: ${kitNames(kit).join(", ")}. Nothing else (no blender unless listed).
People: ${opts.people}. Nights: ${opts.nights === "auto" ? "your choice, 1 to 3, depending on what keeps well and how much stock there is" : opts.nights}.
${ask.length ? `Wishes: ${ask.join("; ")}.` : ""}
${opts.text ? `The cook says: "${opts.text}"` : ""}
Cuisines: ${cuisines.length === 1 ? `all three ideas in ${cuisines[0]} style` : `idea 1 ${cuisines[0]}, idea 2 ${cuisines[1]}, idea 3 ${cuisines[2]}`}.
Recently cooked (don't repeat): ${recent.join("; ") || "nothing yet"}.${teach ? `
Ready to learn (ideas the cook hasn't met, groundwork done): ${teach.ready.map(e => `${e.id} (${e.name})`).join("; ") || "none"}.
To practise: ${teach.practise.map(e => `${e.id} (${e.name})`).join("; ") || "none"}.` : ""}${friend.length ? `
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
export function recipeRequest({ idea, stock, kit, opts, mapList = null, met = [], friend = [], named = [] }) {
  const system = `You write recipes for CupboardCalc, a kitchen app that teaches cooking. ${COOK}
Write the full recipe for the chosen idea, cooked from the cook's stock plus always-there basics${opts.cheap === "cheap" ? " only (nothing to buy)" : " (anything else must be marked to_buy)"}.

Ingredients: one line per ingredient. product_id is the stock id exactly as listed (null for water or anything to buy). use says how much of the stock item goes: for a counted item, count (a whole number); otherwise share: "all", "most", "half" or "a little". amount is what the cook measures, in words ("1 tin", "200 g", "2 tbsp").

Steps: short, in the order to start them; each does one thing. minutes is how long it takes (a whole or half number). kind: "active" if the cook is busy, "waiting" if it cooks by itself (simmer, bake, rest). after lists the ids of steps that must finish first: steps without that dependency run alongside, so the cook does things in parallel (chop while it simmers). Every waiting step over 2 minutes has a timer with a short label. Add a cue where something must be started ahead: preheat the oven, put the kettle on, put a pan of water on to boil ("Put the kettle on now: you'll need boiling water in 4 minutes"), with lead_minutes before the step that needs it.
Teaching: lesson names one idea the meal teaches (lesson.map_id: ${idea.lesson_id ? `use ${idea.lesson_id}` : "its id on the cooking map"}) and says why in a sentence. A step that shows a cooking idea gets a why of one or two plain sentences and that idea's map_id (not every step; null otherwise). Include at least one taste checkpoint: taste, change one thing (salt, acid, heat, sweetness), taste again, and what to notice; give it a "What changed?" question with three short options (one right, two plausible) and the index of the right one.
${named.length ? `Fading help: the cook already knows these ideas well (${named.join(", ")}). Where a step does one of them, write the step as just its name and outcome ("Make a soffritto: soft and sweet, about 10 minutes"), set map_id to it, and put the full sub-steps in detail (a short list) for if they need them. All other steps: detail is null.` : "detail is null on every step."}
${met.length ? `Predict first: on one or two steps that show an idea the cook has already met (${met.join(", ")}), add predict: a question asked before the step is shown ("The sauce tastes flat: what does it need?"), three short options and the index of the right one. Otherwise predict is null.` : "predict is null on every step (the cook hasn't met any ideas yet)."} map_ids: every idea from the cooking map the recipe uses. If it follows a template from the map, slots says what fills each of that template's slots (template id, slot name exactly as listed, and what fills it in a few words); otherwise slots is empty.
${opts.nights > 1 || opts.nights === "auto" ? "If it covers more than one night, give storage: where, how many days, and how to reheat." : ""}
Quantities for ${opts.people} ${opts.people === 1 ? "person" : "people"} × ${opts.nights === "auto" ? "the nights you chose" : `${opts.nights} night${opts.nights > 1 ? "s" : ""}`}.${opts.quick ? " Total time 30 minutes or less." : ""}`;
  const text = `The idea: ${idea.title} (${idea.cuisine}). ${idea.one_line}${idea.to_buy?.length ? ` To buy: ${idea.to_buy.join(", ")}.` : ""}
Kitchen stock (id | name | amount | where | notes):
${stock.lines.join("\n")}
Always there (assume available; quote their ids): ${stock.always.join("; ")}
Kit: ${kitNames(kit).join(", ")}. Nothing else.
${opts.text ? `The cook said: "${opts.text}"` : ""}${friend.length ? `
A friend who cooks by intuition taught the cook these moves. Use them where they genuinely fit; on a step that follows one, set friend to its number, otherwise null:
${friend.join("\n")}` : ""}${mapList ? `
The cooking map (id | name | slots):
${mapList.join("\n")}` : ""}`;
  return { system, text };
}

const Q3 = { type: "array", items: { type: "string" } };
const STEP = { type: "object", additionalProperties: false, required: ["id", "text", "minutes", "kind", "after", "timer", "cue", "why", "map_id", "taste", "predict", "friend", "detail"],
  properties: { id: { type: "string" }, text: { type: "string" }, minutes: { type: "number" }, kind: { enum: ["active", "waiting"] },
    after: { type: "array", items: { type: "string" } },
    timer: { anyOf: [{ type: "null" }, { type: "object", additionalProperties: false, required: ["minutes", "label"], properties: { minutes: { type: "number" }, label: { type: "string" } } }] },
    cue: { anyOf: [{ type: "null" }, { type: "object", additionalProperties: false, required: ["text", "lead_minutes"], properties: { text: { type: "string" }, lead_minutes: { type: "number" } } }] },
    why: nul("string"), map_id: nul("string"), friend: nul("integer"), detail: { anyOf: [{ type: "null" }, { type: "array", items: { type: "string" } }] },
    taste: { anyOf: [{ type: "null" }, { type: "object", additionalProperties: false, required: ["do", "notice", "options", "answer"], properties: { do: { type: "string" }, notice: { type: "string" }, options: Q3, answer: { type: "integer" } } }] },
    predict: { anyOf: [{ type: "null" }, { type: "object", additionalProperties: false, required: ["question", "options", "answer"], properties: { question: { type: "string" }, options: Q3, answer: { type: "integer" } } }] } } };
export const RECIPE_SCHEMA = { type: "object", additionalProperties: false,
  required: ["title", "cuisine", "people", "nights", "total_minutes", "lesson", "storage", "ingredients", "steps", "map_ids", "slots"],
  properties: {
    title: { type: "string" }, cuisine: { type: "string" }, people: { type: "integer" }, nights: { type: "integer" }, total_minutes: { type: "integer" },
    lesson: { type: "object", additionalProperties: false, required: ["name", "why", "map_id"], properties: { name: { type: "string" }, why: { type: "string" }, map_id: { type: "string" } } },
    map_ids: { type: "array", items: { type: "string" } },
    slots: { type: "array", items: { type: "object", additionalProperties: false, required: ["template", "slot", "with"], properties: { template: { type: "string" }, slot: { type: "string" }, with: { type: "string" } } } },
    storage: { anyOf: [{ type: "null" }, { type: "object", additionalProperties: false, required: ["where", "days", "reheat"], properties: { where: { type: "string" }, days: { type: "integer" }, reheat: { type: "string" } } }] },
    ingredients: { type: "array", items: { type: "object", additionalProperties: false, required: ["product_id", "name", "amount", "use", "to_buy"],
      properties: { product_id: nul("string"), name: { type: "string" }, amount: { type: "string" }, to_buy: { type: "boolean" },
        use: { type: "object", additionalProperties: false, required: ["count", "share"], properties: { count: nul("integer"), share: { anyOf: [{ enum: SHARES }, { type: "null" }] } } } } } },
    steps: { type: "array", items: STEP },
  } };

/** Estimates for the cap check (docs/05 §4). */
export const IDEAS_EST = { textTokens: 3000, maxOut: 3000 };
export const RECIPE_EST = { textTokens: 4000, maxOut: 12000 };
