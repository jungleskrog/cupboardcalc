// Quick add without AI (docs/14 step 1c): "2 aubergines, feta, a dozen eggs, 500g rice" → items.
// Pure. Known products are matched by name; new ones are returned for the cook to place once.
import { normalName, productId } from "./kitchen.js";
import { foodFor, isEveryday } from "./foods.js";

const WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const CONTAINERS = "tins?|cans?|packs?|packets?|bags?|bottles?|jars?|boxes|box|tubs?|pots?|bunch(?:es)?|heads?|loa(?:f|ves)|punnets?|cartons?|blocks?|nets?|x";
const WEIGHT = /^(\d+(?:\.\d+)?)\s*(kg|g|grams?|kilos?|ml|l|litres?|liters?|cl|lb|oz)\b\s*(?:of\s+)?/i;

const LEVEL_WORDS = [[/^(?!half\s+a\s+dozen)(?:half(?:\s+a)?|about\s+half(?:\s+a)?)\s+(?:(?:bag|tub|pack|jar|bottle|block|box|tin|carton|loaf)\s+(?:of\s+)?)?/i, "some"],
  [/^(?:some|a\s+bit\s+of|a\s+little|a\s+bit)\s+/i, "some"], [/^(?:a\s+little\s+bit\s+of|nearly\s+(?:out\s+of|empty)|almost\s+(?:out\s+of|gone)|the\s+end\s+of|low\s+on)\s+/i, "low"],
  [/^(?:a\s+full|full|a\s+new|new)\s+(?:(?:bag|tub|pack|jar|bottle|block|box|carton)\s+(?:of\s+)?)?/i, "full"]];
const WHERE_WORDS = [[/\b(?:in\s+the\s+freezer|frozen)\b/i, "freezer"], [/\bin\s+the\s+fridge\b/i, "fridge"], [/\bin\s+the\s+cupboard\b/i, "cupboard"], [/\bon\s+the\s+side\b/i, "side"]];

/**
 * One phrase → { name, n, level, location }: n is a count or null; level is "full" / "some" / "low" when the cook
 * said how much ("half a bag of spinach", "a bit of feta"); location when they said where ("frozen peas").
 */
export function parsePhrase(raw) {
  let s = String(raw).trim().replace(/\s+/g, " ").replace(/^and\s+/i, "");
  if (!s) return null;
  let level = null, location = null;
  for (const [re, loc] of WHERE_WORDS) if (re.test(s)) { location = loc; s = s.replace(re, " ").replace(/\s+/g, " ").trim(); break; }
  for (const [re, l] of LEVEL_WORDS) { const m2 = s.match(re); if (m2) { level = l; s = s.slice(m2[0].length); break; } }
  let n = null;
  let m;
  if ((m = s.match(/^half\s+a\s+dozen\s+/i))) { n = 6; s = s.slice(m[0].length); }
  else if ((m = s.match(/^(?:a\s+)?dozen\s+/i))) { n = 12; s = s.slice(m[0].length); }
  else if ((m = s.match(WEIGHT))) { s = s.slice(m[0].length); }
  else if ((m = s.match(/^(\d+)\s*(?:x\s*)?/i))) { n = +m[1]; s = s.slice(m[0].length); }
  else if ((m = s.match(/^([a-z]+)\s+/i)) && WORDS[m[1].toLowerCase()] != null) { n = WORDS[m[1].toLowerCase()]; s = s.slice(m[0].length); }
  // "2 tins of chickpeas", "pack of tortillas", "500g of rice"
  s = s.replace(new RegExp(`^(?:${CONTAINERS})\\s+(?:of\\s+)?`, "i"), "");
  s = s.replace(/\s*(?:x\s*\d+|\(\s*\d+\s*\))$/i, m2 => { const k = m2.match(/\d+/); if (k && n == null) n = +k[0]; return ""; });
  s = s.trim();
  if (!s) return null;
  if (n === 1 && /^(a|an)\b/i.test(raw.trim())) n = null;   // "a feta" means "some feta", not a count of 1
  return { name: s, n, level, location };
}

/** Edit distance between two short strings (for spotting "spinnach" ≈ "spinach"). */
function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
/** A product the cook already has whose name is a near-miss of this one (a typo, not a different food), or null. */
export function closeMatch(name, products) {
  const n = normalName(name);
  if (n.length < 5) return null;                 // short words differ by one letter too easily (pear / pea)
  const allow = n.length >= 9 ? 2 : 1;
  let best = null, bestD = Infinity;
  for (const p of products.values()) {
    const m = normalName(p.name);
    if (m[0] !== n[0] || m.length < 5) continue;   // a typo keeps the first letter
    const d = distance(n, m); if (d <= allow && d < bestD) { best = p; bestD = d; }
  }
  return best;
}

/** The whole line → items, each matched to a known product where possible. */
export function parseQuick(text, products = new Map()) {
  const byNorm = new Map([...products.values()].map(p => [normalName(p.name), p]));
  return String(text || "")
    .split(/,|;|\n|\s+&\s+|\s+and\s+(?=\d|a\s|an\s|some\s)/i)
    .map(parsePhrase)
    .filter(Boolean)
    .map(({ name, n, level, location }) => {
      const known = products.get(productId(name)) || byNorm.get(normalName(name)) || closeMatch(name, products);
      if (known) return { name: known.name, n, level, product: known.id, known: true, amount: known.amount, location: known.location, always: !!known.always, unit: known.unit || null };
      const f = foodFor(name);   // the food list's defaults for something new
      const amount = n != null ? "count" : f?.unit ? "count" : "level";
      return { name: f ? f.name : name, n: amount === "count" ? n ?? 1 : null, level, product: productId(f ? f.name : name), known: false, amount,
        location: location || f?.location || null, always: !!f?.always, unit: f?.unit || null, life: f?.life || null, everyday: isEveryday(f ? f.name : name) };
    });
}

// A first guess at where a new item lives, for the cook to correct once (it's remembered per product).
const WHERE = [
  ["freezer", /\b(frozen|ice cream|ice|peas|edamame|gyoza|puff pastry|filo|sorbet)\b/],
  ["fridge", /\b(milk|cheese|feta|halloumi|mozzarella|ricotta|paneer|yogh?urt|butter|cream|egg|tofu|tempeh|hummus|houmous|spinach|salad|lettuce|rocket|coriander|parsley|basil|mint|dill|chive|pesto|kimchi|miso|mushroom|courgette|pepper|leek|celery|carrot|broccoli|cauliflower|kale|cabbage|grape|berr(y|ie)|lemon|lime|juice|gnocchi|fresh pasta)\w*\b/],
  ["side", /\b(bread|loaf|sourdough|bagel|wrap|tortilla|pitta|banana|apple|pear|orange|avocado|tomato|onion|garlic|potato|sweet potato|squash)\w*\b/],
];
export function guessLocation(name) {
  const n = String(name || "").toLowerCase();
  for (const [loc, re] of WHERE) if (re.test(n)) return loc;
  return "cupboard";
}

// ---- tidying with Haiku (≈0.03p): typos, matching what's already there, amounts and places ----
export const TIDY_SYSTEM = `You tidy a line a home cook typed to add food to their kitchen app, e.g. "2 tins chickpeas, half bag spinnach, frozen peas, garam masla".
Split it into items. name: the food's plain name, spelled correctly, with a capital first letter ("Spinach", "Garam masala"); keep their words otherwise. match_id: the id of an item they already have that this is (from the list), else "". kind: "count" for things people count (tins, eggs, burgers, single vegetables), "level" for things used up gradually. count: how many (0 for level items). level: for level items, how much they said they have: "full" (default, e.g. a new pack), "some" (half, a bit of) or "low" (nearly out); "full" for count items. location: where it lives: fridge, freezer, cupboard or side (frozen → freezer; bread, fruit, onions, potatoes → side). always: true for basics that are nearly always in the cupboard (salt, oils, dried spices and herbs, stock cubes, flour, sugar, soy sauce, vinegar). Ignore anything that isn't food.`;
export const TIDY_SCHEMA = { type: "object", additionalProperties: false, required: ["items"], properties: { items: { type: "array", items: { type: "object", additionalProperties: false,
  required: ["name", "match_id", "kind", "count", "level", "location", "always"], properties: { name: { type: "string" }, match_id: { type: "string" }, kind: { enum: ["count", "level"] },
    count: { type: "integer" }, level: { enum: ["full", "some", "low"] }, location: { enum: ["fridge", "freezer", "cupboard", "side"] }, always: { type: "boolean" } } } } } };
export const tidyText = (line, products) => `They typed: "${String(line).slice(0, 500)}"\n\nWhat they already have (id | name | where | counted or level):\n${[...products.values()].map(p => `${p.id} | ${p.name} | ${p.location} | ${p.amount}`).join("\n") || "(nothing yet)"}`;
/** Haiku's items → preview items (the same shape parseQuick returns), checked: real ids, sane numbers. */
export function checkTidy(raw, products) {
  return (raw?.items || []).filter(i => String(i.name || "").trim()).slice(0, 30).map(i => {
    const known = products.get(i.match_id) || products.get(productId(i.name)) || closeMatch(i.name, products);
    const amount = known ? known.amount : i.kind === "count" ? "count" : "level";
    const n = amount === "count" ? Math.max(1, Math.min(99, Math.round(+i.count || 1))) : null;
    const f = known ? null : foodFor(i.name);
    return { name: known ? known.name : String(i.name).trim().slice(0, 60), n, unit: known ? known.unit || null : f?.unit || null, life: f?.life || null,
      level: amount === "level" ? (["full", "some", "low"].includes(i.level) ? i.level : "full") : null,
      product: known ? known.id : productId(i.name), known: !!known, amount, location: known ? known.location : (["fridge", "freezer", "cupboard", "side"].includes(i.location) ? i.location : null),
      always: known ? !!known.always : !!i.always, everyday: known ? !!known.everyday : isEveryday(i.name), tidied: true };
  });
}
