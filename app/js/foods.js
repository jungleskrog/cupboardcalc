// A list of common foods (UK, vegetarian, the sort of thing Aldi sells) with sensible defaults, so adding is quick
// and counts are worded properly ("3 tins", "6 bananas"). Pure. The cook can still add anything; items not on the
// list get vaguer wording. Format: "Name | count word (plural; empty = used gradually) | where | usual life in days
// (empty = keeps) | basic (always there)".
import { normalName } from "./kitchen.js";

const RAW = `
Eggs|eggs|fridge|28|
Milk||fridge|7|
Oat milk||cupboard||
Butter||fridge|45|
Greek yoghurt||fridge|14|
Natural yoghurt||fridge|14|
Double cream||fridge|7|
Crème fraîche||fridge|10|
Feta||fridge|21|
Halloumi|blocks|fridge|30|
Mozzarella|balls|fridge|10|
Cheddar||fridge|30|
Vegetarian hard cheese||fridge|30|
Ricotta|tubs|fridge|7|
Paneer|blocks|fridge|14|
Cottage cheese|tubs|fridge|7|
Tofu|blocks|fridge|10|
Tempeh|packs|fridge|14|
Hummus|tubs|fridge|7|
Pesto|jars|fridge|14|
Kimchi|jars|fridge|30|
Miso||fridge||
Fresh pasta|packs|fridge|5|
Gnocchi|packs|fridge|10|
Spinach||fridge|5|
Rocket||fridge|5|
Lettuce|heads|fridge|7|
Salad leaves||fridge|5|
Kale||fridge|7|
Coriander||fridge|7|
Parsley||fridge|7|
Basil||fridge|5|
Mint||fridge|7|
Dill||fridge|7|
Chives||fridge|7|
Spring onions|bunches|fridge|7|
Mushrooms||fridge|6|
Courgettes|courgettes|fridge|10|
Aubergines|aubergines|fridge|10|
Peppers|peppers|fridge|10|
Chillies|chillies|fridge|14|
Carrots|carrots|fridge|21|
Celery||fridge|14|
Leeks|leeks|fridge|14|
Broccoli|heads|fridge|7|
Cauliflower|heads|fridge|7|
Cabbage|heads|fridge|21|
Green beans||fridge|7|
Mangetout||fridge|5|
Asparagus|bunches|fridge|4|
Beetroot|beetroots|fridge|14|
Cucumber|cucumbers|fridge|7|
Cherry tomatoes||fridge|7|
Lemons|lemons|fridge|21|
Limes|limes|fridge|21|
Ginger||fridge|21|
Berries||fridge|4|
Grapes||fridge|7|
Tomatoes|tomatoes|side|7|
Onions|onions|side|30|
Red onions|onions|side|30|
Shallots|shallots|side|30|
Garlic|bulbs|side|30|
Potatoes||side|21|
Sweet potatoes|sweet potatoes|side|21|
Butternut squash|squashes|side|30|
Bananas|bananas|side|6|
Apples|apples|side|21|
Oranges|oranges|side|21|
Pears|pears|side|10|
Avocados|avocados|side|4|
Bread||side|5|
Sourdough|loaves|side|5|
Wraps|wraps|cupboard|14|
Tortillas|tortillas|cupboard|14|
Pitta|pittas|side|5|
Naan|naans|side|5|
Bagels|bagels|side|5|
Chickpeas|tins|cupboard||
Butter beans|tins|cupboard||
Kidney beans|tins|cupboard||
Black beans|tins|cupboard||
Cannellini beans|tins|cupboard||
Baked beans|tins|cupboard||
Chopped tomatoes|tins|cupboard||
Coconut milk|tins|cupboard||
Sweetcorn|tins|cupboard||
Passata|cartons|cupboard||
Tomato purée|tubes|cupboard||
Red lentils||cupboard||
Green lentils||cupboard||
Puy lentils||cupboard||
Pasta||cupboard||
Spaghetti||cupboard||
Lasagne sheets||cupboard||
Noodles|nests|cupboard||
Rice noodles||cupboard||
Basmati rice||cupboard||
Rice||cupboard||
Risotto rice||cupboard||
Brown rice||cupboard||
Couscous||cupboard||
Bulgur wheat||cupboard||
Quinoa||cupboard||
Oats||cupboard||
Polenta||cupboard||
Breadcrumbs||cupboard||
Peanut butter|jars|cupboard||
Tahini|jars|cupboard||
Honey|jars|cupboard||
Maple syrup|bottles|cupboard||
Harissa|jars|cupboard||
Gochujang|tubs|cupboard||
Curry paste|jars|cupboard||
Sriracha|bottles|cupboard||
Mustard|jars|cupboard||
Mayonnaise|jars|cupboard||
Ketchup|bottles|cupboard||
Pomegranate molasses|bottles|cupboard||
Black garlic|bulbs|cupboard||
Capers|jars|cupboard||
Olives|jars|cupboard||
Sun-dried tomatoes|jars|cupboard||
Roasted peppers|jars|cupboard||
Walnuts||cupboard||
Almonds||cupboard||
Cashews||cupboard||
Pine nuts||cupboard||
Sesame seeds||cupboard||
Pumpkin seeds||cupboard||
Raisins||cupboard||
Dates||cupboard||
Dried apricots||cupboard||
Dark chocolate|bars|cupboard||
Salt||cupboard||1
Black pepper||cupboard||1
Olive oil||cupboard||1
Vegetable oil||cupboard||1
Sesame oil||cupboard||1
Vegetable stock cubes||cupboard||1
Plain flour||cupboard||1
Cornflour||cupboard||1
Sugar||cupboard||1
Soy sauce||cupboard||1
White wine vinegar||cupboard||1
Balsamic vinegar||cupboard||1
Rice vinegar||cupboard||1
Dried oregano||cupboard||1
Dried mixed herbs||cupboard||1
Ground cumin||cupboard||1
Cumin seeds||cupboard||1
Ground coriander||cupboard||1
Smoked paprika||cupboard||1
Paprika||cupboard||1
Chilli flakes||cupboard||1
Turmeric||cupboard||1
Garam masala||cupboard||1
Curry powder||cupboard||1
Cinnamon||cupboard||1
Mustard seeds||cupboard||1
Bay leaves||cupboard||1
Za'atar||cupboard||1
Sumac||cupboard||1
Peas||freezer||
Frozen spinach||freezer||
Edamame||freezer||
Sweetcorn (frozen)||freezer||
Mixed veg||freezer||
Puff pastry|sheets|freezer||
Filo pastry|packs|freezer||
Veggie burgers|burgers|freezer||
Spicy bean burgers|burgers|freezer||
Veggie sausages|sausages|freezer||
Veggie mince||freezer||
Gyoza|gyoza|freezer||
Ice cream|tubs|freezer||
`;

export const FOODS = RAW.trim().split("\n").map(l => { const [name, unit, location, life, basic] = l.split("|"); return { name, unit: unit || null, location, life: life ? +life : null, always: basic === "1" }; });
const BY = new Map(FOODS.map(f => [normalName(f.name), f]));

/** The list entry for a name (any case, singular or plural), or null. */
export const foodFor = name => BY.get(normalName(name)) || null;

/**
 * Names matching what's typed, best first: the cook's own items before the list (their own list grows as they add
 * things, out-of-stock ones included, so re-adding is one tap), then the list's, without duplicates.
 */
export function suggest(fragment, own = [], limit = 6) {
  const f = String(fragment || "").trim().toLowerCase();
  if (f.length < 2) return [];
  const rank = arr => [...arr.filter(x => x.name.toLowerCase().startsWith(f)).sort((a, b) => a.name.localeCompare(b.name)),
    ...arr.filter(x => !x.name.toLowerCase().startsWith(f) && x.name.toLowerCase().includes(f))];
  const mine = rank(own).map(x => ({ ...x, mine: true }));
  const seen = new Set(mine.map(x => normalName(x.name)));
  return [...mine, ...rank(FOODS).filter(x => !seen.has(normalName(x.name)))].slice(0, limit);
}

/** "3 tins", "6 eggs", "1 tin", or just "3" when there's no word for it. */
export function countWords(n, unit) {
  if (!unit) return String(n);
  if (n !== 1) return `${n} ${unit}`;
  const one = { loaves: "loaf", squashes: "squash", tomatoes: "tomato", "sweet potatoes": "sweet potato", bunches: "bunch", gyoza: "gyoza" }[unit];
  return `1 ${one || unit.replace(/s$/, "")}`;
}

// Common dried herbs and spices: with the "plenty of herbs and spices" setting on (the default), recipes may use these
// without them being in stock (D77). Fresh herbs are not on this list: they go off, so they're tracked.
export const SPICES = ["salt", "black pepper", "peppercorns", "dried oregano", "dried mixed herbs", "dried thyme", "dried rosemary", "dried basil", "dried parsley", "dried mint",
  "dried dill", "dried sage", "bay leaves", "ground cumin", "cumin seeds", "ground coriander", "coriander seeds", "smoked paprika", "paprika", "sweet paprika", "chilli flakes",
  "chilli powder", "cayenne pepper", "turmeric", "garam masala", "curry powder", "cinnamon", "ground ginger", "nutmeg", "cardamom", "cloves", "allspice", "star anise",
  "fennel seeds", "mustard seeds", "fenugreek", "nigella seeds", "chinese five spice", "five spice", "za'atar", "sumac", "ras el hanout", "dried chillies", "garlic granules",
  "onion powder", "mixed spice", "caraway seeds", "celery salt"];
const SPICE_SET = new Set(SPICES.map(normalName));
/** Is this a common dried herb or spice? ("2 tsp ground cumin" → yes; "fresh coriander" → no). */
export function isSpice(name) {
  const n = normalName(String(name || "").replace(/^\s*[\d½¼¾.]+\s*(tsp|tbsp|teaspoons?|tablespoons?|pinch(es)?|g)\b\s*(of\s+)?/i, ""));
  if (/\bfresh\b/.test(n)) return false;
  return SPICE_SET.has(n) || [...SPICE_SET].some(s => n === `ground ${s}` || n === `dried ${s}` || n.endsWith(` ${s}`) && s.split(" ").length > 1);
}

// Foods most people get through steadily without thinking: new ones are marked everyday (their level is estimated, D79).
const EVERYDAY = new Set(["bread", "sourdough", "milk", "oat milk", "butter", "egg", "greek yoghurt", "natural yoghurt", "cheddar", "banana", "apple", "orange", "oat"].map(normalName));
export const isEveryday = name => EVERYDAY.has(normalName(name));
