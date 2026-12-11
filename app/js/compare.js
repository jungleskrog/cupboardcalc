// Choosing the recipe model (docs/16 step 3d). Pure: the five requests, the cost estimate, the blind order,
// and the result. Nothing here calls the API; the screen asks for a yes before it runs (confirm spend first).
import { MODELS, RECIPE_EST, IDEAS_EST, DEFAULT_MODEL } from "./cook.js";
import { estimateUsd, toGbp } from "./prices.js";

export const MODEL_IDS = MODELS.map(m => m[0]);
export const GOOD_ENOUGH_SHARE = 0.8;   // good enough in at least 4 of 5

const BASE = { quick: false, light: false, protein: false, soon: true, cheap: "normal", people: 1, nights: 1, text: "" };
/** Five different requests on the same real kitchen, each led by a different cuisine from the rotation. */
export function situations(cuisinesInOrder) {
  const c = i => cuisinesInOrder[i % Math.max(1, cuisinesInOrder.length)] || "any";
  return [
    { label: "An everyday meal", opts: { ...BASE }, cuisine: c(0) },
    { label: "Quick, high protein", opts: { ...BASE, quick: true, protein: true }, cuisine: c(1) },
    { label: "Light", opts: { ...BASE, light: true }, cuisine: c(2) },
    { label: "Rich, for two nights", opts: { ...BASE, cheap: "rich", nights: 2 }, cuisine: c(3) },
    { label: "Cheap, using things up", opts: { ...BASE, cheap: "cheap" }, cuisine: c(4) },
  ];
}

/**
 * What the whole comparison costs: five idea calls on Haiku, fifteen recipes. "typical" assumes a recipe reply of
 * about 5,000 tokens (thinking included); "most" assumes every reply uses its full allowance (what the cap checks).
 */
export function estimate(n = 5, typicalOut = 5000) {
  const sum = (ideasEst, recipeEst) => {
    const byModel = Object.fromEntries(MODEL_IDS.map(m => [m, n * estimateUsd(m, recipeEst)]));
    const usd = n * estimateUsd(DEFAULT_MODEL, ideasEst) + Object.values(byModel).reduce((a, b) => a + b, 0);
    return { usd, gbp: toGbp(usd), byModel };
  };
  const most = sum(IDEAS_EST, RECIPE_EST);
  const typical = sum({ ...IDEAS_EST, maxOut: 1500 }, { ...RECIPE_EST, maxOut: typicalOut });
  return { typical, most, gbp: typical.gbp, byModel: typical.byModel };
}

/** A fixed shuffle per situation, so A/B/C don't give the model away and don't change on reload. */
export function blindOrder(seed) {
  let x = seed >>> 0 || 1;
  const rnd = () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296);
  const order = [...MODEL_IDS];
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  return order;
}

/**
 * The result. `rounds`: [{ recipes: { model: { recipe | error, gbp } }, judged: { best: model, good: { model: bool } } }].
 * A recipe that failed CupboardCalc's checks counts as not good enough.
 */
export function summary(rounds) {
  const stats = Object.fromEntries(MODEL_IDS.map(m => [m, { model: m, best: 0, good: 0, failed: 0, gbp: 0, n: 0 }]));
  for (const r of rounds) for (const m of MODEL_IDS) {
    const got = r.recipes?.[m];
    if (!got) continue;
    const s = stats[m];
    s.n++; s.gbp += got.gbp || 0;
    if (got.error) s.failed++;
    if (!got.error && r.judged?.good?.[m]) s.good++;
    if (r.judged?.best === m) s.best++;
  }
  const list = MODEL_IDS.map(m => stats[m]);   // cheapest first (MODELS is ordered by price)
  const pick = list.find(s => s.n > 0 && s.good / s.n >= GOOD_ENOUGH_SHARE) || list.reduce((a, b) => (b.good > a.good ? b : a));
  return { list, pick: pick.model };
}

export const allJudged = rounds => rounds.length > 0 && rounds.every(r => r.judged?.best && MODEL_IDS.every(m => r.recipes?.[m]?.error || typeof r.judged.good?.[m] === "boolean"));
