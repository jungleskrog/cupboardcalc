// Quick add without AI (docs/14 step 1c): "2 aubergines, feta, a dozen eggs, 500g rice" → items.
// Pure. Known products are matched by name; new ones are returned for the cook to place once.
import { normalName, productId } from "./kitchen.js";

const WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const CONTAINERS = "tins?|cans?|packs?|packets?|bags?|bottles?|jars?|boxes|box|tubs?|pots?|bunch(?:es)?|heads?|loa(?:f|ves)|punnets?|cartons?|blocks?|nets?|x";
const WEIGHT = /^(\d+(?:\.\d+)?)\s*(kg|g|grams?|kilos?|ml|l|litres?|liters?|cl|lb|oz)\b\s*(?:of\s+)?/i;

/** One phrase → { name, n } where n is a count or null (a weight or no number: stock goes in as "full"). */
export function parsePhrase(raw) {
  let s = String(raw).trim().replace(/\s+/g, " ").replace(/^and\s+/i, "");
  if (!s) return null;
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
  return { name: s, n };
}

/** The whole line → items, each matched to a known product where possible. */
export function parseQuick(text, products = new Map()) {
  const byNorm = new Map([...products.values()].map(p => [normalName(p.name), p]));
  return String(text || "")
    .split(/,|;|\n|\s+&\s+|\s+and\s+(?=\d|a\s|an\s|some\s)/i)
    .map(parsePhrase)
    .filter(Boolean)
    .map(({ name, n }) => {
      const known = products.get(productId(name)) || byNorm.get(normalName(name)) || null;
      return { name: known ? known.name : name, n, product: known ? known.id : productId(name), known: !!known,
        amount: known ? known.amount : n != null ? "count" : "level", location: known ? known.location : null };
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
