// The kitchen, worked out from the event log (docs/03). Pure functions: no browser APIs.
//
// Events (all appended, never edited; docs/08):
//   place.add     { place: { id, name } }            place.rename { target, name }
//   product.add   { product: { id, name, location, amount, pack, freshDays, always, veg } }
//   product.edit  { target, changes }                 (whitelisted fields)
//   stock.add     { place, product, n? }              bought: a count goes up by n (or the pack), a level goes to full
//   stock.set     { place, product, count? | level? } set the amount outright
//   stock.move    { place, product, location }        this item lives somewhere else in this place
//   kit.set       { items }                           setup.done {}
//   stock.checked { place, product }                  the fridge check: still here (stops asking for a while)
//   stock.flag    { place, product, useNow }          the fridge check: going off → use now
//   stock.useby   { place, product, date }            a use-by date the cook set ("YYYY-MM-DD", or null to clear) (D91)
//   undo          { target }                          cancels an earlier event (an undo can itself be undone)
//
// Ids that two devices might create independently are worked out, not random, so the same thing made on
// the phone and the Mac is one thing after sync: products from their name, the first place and the
// starter items fixed.

export const LOCATIONS = [["fridge", "Fridge"], ["freezer", "Freezer"], ["cupboard", "Cupboard"], ["side", "Side"]];
export const LOCATION_NAMES = Object.fromEntries(LOCATIONS);
export const LEVELS = ["full", "some", "low", "out"];
export const DEFAULT_PLACE = { id: "home", name: "Home" };
export const KIT = [["fan-oven", "Fan oven"], ["gas-hob", "Gas hob"], ["air-fryer", "Air fryer"], ["rice-cooker", "Rice cooker"], ["scales", "Scales"],
  ["microwave", "Microwave"], ["stick-blender", "Stick blender"], ["blender", "Blender"], ["food-processor", "Food processor"], ["slow-cooker", "Slow cooker"]];
export const DEFAULT_KIT = ["fan-oven", "gas-hob", "air-fryer", "rice-cooker", "scales"];   // D3
export const STARTERS = ["Salt", "Black pepper", "Olive oil", "Vegetable oil", "Vegetable stock cubes", "Plain flour", "Sugar", "Soy sauce",
  "White wine vinegar", "Dried oregano", "Ground cumin", "Smoked paprika", "Chilli flakes", "Dried mixed herbs"];
const USE_SOON_SHARE = 0.7;   // "use soon" once 70% of an item's usual life has passed; "check" once it's all gone by
const RECHECK_SHARE = 0.5;    // after "still here", ask again once another half of its life has passed

// Usual life in days when the cook hasn't set one (docs/17): from the name first, then where it lives. Cupboard and
// freezer things keep. A guess for asking "still good?", never for throwing anything away.
const LIFE = [[/\b(coriander|parsley|basil|mint|dill|chives?|tarragon|rocket|watercress|cress|herbs?)\b/, 7], [/\b(salad|lettuce|spinach|leaves|beansprouts?)\b/, 5],
  [/\bmushrooms?\b/, 6], [/\b(berr(y|ies)|strawberr|raspberr|blueberr)/, 4], [/\b(milk|cream)\b/, 7], [/\b(bread|loaf|sourdough|bagels?|baguette|pittas?|wraps?|tortillas?)\b/, 5],
  [/\b(bananas?)\b/, 6], [/\b(avocados?)\b/, 4], [/\b(yogh?urt|houmous|hummus|tofu|pesto|fresh pasta|gnocchi)\b/, 10], [/\beggs?\b/, 28],
  [/\b(cheese|feta|halloumi|cheddar|mozzarella|paneer|ricotta|parmesan)\b/, 21], [/\b(butter)\b/, 45], [/\b(onions?|potato(es)?|garlic|squash)\b/, 21],
  [/\b(apples?|oranges?|lemons?|limes?|pears?)\b/, 21], [/\bleftovers?\b/, 3]];
export function usualLife(product) {
  if (product?.freshDays) return product.freshDays;
  if (!product || ["cupboard", "freezer"].includes(product.location)) return null;
  const n = String(product.name || "").toLowerCase();
  for (const [re, d] of LIFE) if (re.test(n)) return d;
  return product.location === "fridge" ? 10 : product.location === "side" ? 10 : null;
}
const EDITABLE = ["name", "location", "amount", "pack", "freshDays", "always", "veg", "unit", "everyday"];

// ---- names and ids ----
const KEEP_S = new Set(["molasses", "hummus", "houmous", "couscous", "asparagus", "swiss", "grass", "cress"]);
function singular(w) {
  if (w.length < 4 || KEEP_S.has(w) || /(ss|us|is)$/.test(w)) return w;
  if (/ies$/.test(w)) return w.slice(0, -3) + "y";
  if (/(oes|ches|shes|xes)$/.test(w)) return w.slice(0, -2);
  if (/s$/.test(w)) return w.slice(0, -1);
  return w;
}
/** "Spring Onions " → "spring onion": for matching only; the cook's own words are what's shown. */
export function normalName(s) {
  const words = String(s || "").toLowerCase().replace(/[^\p{L}\p{N}' -]/gu, " ").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (!words.length) return "";
  words[words.length - 1] = singular(words.at(-1));
  return words.join(" ");
}
export const productId = name => "p-" + normalName(name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const placeId = name => "pl-" + normalName(name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// ---- building events (returned as [type, data] for makeEvent) ----
export function newProduct({ name, location = "cupboard", amount = "level", pack = null, freshDays = null, always = false, veg = "yes", unit = null, everyday = false }) {
  const clean = String(name || "").trim().replace(/\s+/g, " ");
  if (!clean) throw new Error("A product needs a name.");
  if (!LOCATION_NAMES[location]) throw new Error(`Unknown location: ${location}`);
  if (!["level", "count"].includes(amount)) throw new Error(`Unknown amount type: ${amount}`);
  return ["product.add", { product: { id: productId(clean), name: clean[0].toUpperCase() + clean.slice(1), location, amount,
    pack: amount === "count" ? Math.max(1, +pack || 1) : null, freshDays: freshDays ? +freshDays : null, always: !!always, veg,
    unit: amount === "count" && unit ? String(unit).trim().toLowerCase().slice(0, 20) : null, everyday: !!everyday } }];
}
export const addStock = (place, product, n = null) => ["stock.add", n ? { place, product, n: +n } : { place, product }];
export const setLevel = (place, product, level) => {
  if (!LEVELS.includes(level)) throw new Error(`Unknown level: ${level}`);
  return ["stock.set", { place, product, level }];
};
export const setCount = (place, product, count) => ["stock.set", { place, product, count: Math.max(0, Math.round(+count || 0)) }];
export const moveItem = (place, product, location) => ["stock.move", { place, product, location }];
export const editProduct = (target, changes) => ["product.edit", { target, changes: Object.fromEntries(Object.entries(changes).filter(([k]) => EDITABLE.includes(k))) }];
export const addPlace = name => {
  const clean = String(name || "").trim();
  if (!clean) throw new Error("A place needs a name.");
  return ["place.add", { place: { id: placeId(clean), name: clean } }];
};
export const undo = target => ["undo", { target }];

// ---- the reducer ----
/** Which events have been undone. Undos always point back in time, so walking from newest to oldest is enough. */
export function undoneSet(events) {
  const undone = new Set();
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.type === "undo" && !undone.has(e.id)) undone.add(e.target);
  }
  return undone;
}

export function reduce(events) {
  const undone = undoneSet(events);
  const s = { places: new Map([[DEFAULT_PLACE.id, { ...DEFAULT_PLACE }]]), products: new Map(), stock: new Map(), kit: [...DEFAULT_KIT], setup: false, undone };
  const itemOf = (place, product, at) => {
    if (!s.stock.has(place)) s.stock.set(place, new Map());
    const m = s.stock.get(place);
    if (!m.has(product)) m.set(product, { product, place, count: 0, level: "out", location: null, addedAt: null, updatedAt: at, restocks: [], setAt: null });
    return m.get(product);
  };
  for (const e of events) {
    if (undone.has(e.id) || e.type === "undo") continue;
    switch (e.type) {
      case "place.add": if (e.place?.id && !s.places.has(e.place.id)) s.places.set(e.place.id, { id: e.place.id, name: e.place.name }); break;
      case "place.rename": if (s.places.has(e.target) && e.name) s.places.get(e.target).name = e.name; break;
      case "product.add": if (e.product?.id && !s.products.has(e.product.id)) s.products.set(e.product.id, { ...e.product }); break;
      case "product.edit": {
        const p = s.products.get(e.target);
        if (!p) break;
        const before = p.amount;
        for (const [k, v] of Object.entries(e.changes || {})) if (EDITABLE.includes(k)) p[k] = v;
        // switching how it's kept must not make an item look "out": something you had stays had
        if (before !== p.amount) for (const items of s.stock.values()) {
          const it = items.get(p.id);
          if (!it) continue;
          if (p.amount === "count" && it.count <= 0 && it.level !== "out") it.count = Math.max(1, p.pack || 1);
          if (p.amount === "level" && it.level === "out" && it.count > 0) it.level = "full";
        }
        break;
      }
      case "stock.add": {
        const p = s.products.get(e.product);
        if (!p) break;
        const it = itemOf(e.place, e.product, e.at);
        if (p.amount === "count") it.count = Math.max(0, it.count) + (e.n || p.pack || 1);
        else it.level = "full";
        it.addedAt = e.at; it.updatedAt = e.at; it.checkedAt = null; it.useNow = false; it.restocks.push(e.at); it.setAt = null; it.useBy = null;
        break;
      }
      case "stock.set": {
        if (!s.products.has(e.product)) break;
        const it = itemOf(e.place, e.product, e.at);
        const wasOut = isOut(it, s.products.get(e.product));
        if (e.count != null) it.count = Math.max(0, e.count);
        if (e.level) it.level = e.level;
        if (wasOut && !isOut(it, s.products.get(e.product))) { it.addedAt = e.at; it.checkedAt = null; it.useNow = false; it.useBy = null; }
        it.updatedAt = e.at; it.setAt = e.at;
        break;
      }
      case "stock.move": if (s.products.has(e.product) && LOCATION_NAMES[e.location]) { itemOf(e.place, e.product, e.at).location = e.location; } break;
      case "stock.checked": { const it = s.stock.get(e.place)?.get(e.product); if (it) it.checkedAt = e.at; break; }
      case "stock.flag": { const it = s.stock.get(e.place)?.get(e.product); if (it) it.useNow = !!e.useNow; break; }
      case "stock.useby": { const it = s.stock.get(e.place)?.get(e.product); if (it) it.useBy = /^\d{4}-\d{2}-\d{2}$/.test(e.date || "") ? e.date : null; break; }
      case "kit.set": if (Array.isArray(e.items)) s.kit = [...e.items]; break;
      case "setup.done": s.setup = true; break;
    }
  }
  return s;
}

export const isOut = (item, product) => (product?.amount === "count" ? item.count <= 0 : item.level === "out");

/**
 * How fresh an item is (docs/03 §3, docs/17): "now" (the cook said it's going off), "check" (its usual life has
 * passed: ask in the fridge check), "soon" (most of its life has gone), or null.
 */
/** Days until a use-by date the cook set (the end of that day), or null. */
export const daysToUseBy = (item, now) => item.useBy ? (Date.parse(item.useBy + "T23:59:59") - now) / 864e5 : null;

export function freshness(item, product, now) {
  if (item.useNow) return "now";
  const ub = daysToUseBy(item, now);
  if (ub != null) return ub < 0 ? "check" : ub < 1 ? "now" : ub < 3 ? "soon" : null;   // the cook's date beats the usual life (D91)
  const life = usualLife(product);
  if (!life || !item.addedAt) return null;
  const days = (now - Date.parse(item.addedAt)) / 864e5;
  if (days >= life) {
    const sinceCheck = item.checkedAt ? (now - Date.parse(item.checkedAt)) / 864e5 : Infinity;
    return sinceCheck < life * RECHECK_SHARE ? "soon" : "check";
  }
  return days >= life * USE_SOON_SHARE ? "soon" : null;
}
const FRESH_ORDER = { now: 3, check: 2, soon: 1 };

// ---- everyday items (D79): how much is left is estimated from how fast the cook gets through them ----
const LEVEL_FRAC = { full: 1, some: 0.6, low: 0.25, out: 0 };
/** Typical days between restocks (median of the gaps), else the usual life, else a week. */
export function typicalDays(item, product) {
  const r = (item.restocks || []).map(Date.parse).sort((a, b) => a - b);
  const gaps = r.slice(1).map((t, i) => (t - r[i]) / 864e5).filter(g => g >= 0.5).sort((a, b) => a - b);
  if (gaps.length) return Math.max(1, gaps[Math.floor(gaps.length / 2)]);
  return usualLife(product) || 7;
}
/** The estimate for an everyday item: { level, frac } (frac of a full pack left), or null for other items. */
export function estimate(item, product, now) {
  if (!product?.everyday || !item.addedAt || isOut(item, product)) return null;
  const since = Date.parse(item.setAt || item.addedAt);
  const start = item.setAt ? (product.amount === "count" ? 1 : LEVEL_FRAC[item.level] ?? 1) : 1;
  const frac = Math.max(0, start - (now - since) / 864e5 / typicalDays(item, product));
  return { frac, level: frac >= 0.75 ? "full" : frac >= 0.4 ? "some" : frac > 0.1 ? "low" : "out" };
}

/** Whole days of an item's usual life left (negative once past it), or null if it keeps. */
export function daysLeft(item, product, now) {
  const ub = daysToUseBy(item, now);
  if (ub != null) return Math.max(0, Math.floor(ub));
  const life = usualLife(product);
  if (!life || !item.addedAt) return null;
  return Math.round(life - (now - Date.parse(item.addedAt)) / 864e5);
}

/** What the Kitchen screen shows for one place. */
export function kitchenView(state, place, now = Date.now(), filter = "") {
  const f = normalName(filter);
  const out = { byLocation: Object.fromEntries(LOCATIONS.map(([k]) => [k, []])), out: [], always: [], total: 0 };
  const items = state.stock.get(place) || new Map();
  for (const it of items.values()) {
    const p = state.products.get(it.product);
    if (!p) continue;
    if (f && !normalName(p.name).includes(f)) continue;
    const row = { id: p.id, name: p.name, amount: p.amount, unit: p.unit || null, count: it.count, level: it.level, location: it.location || p.location,
      fresh: freshness(it, p, now), always: p.always, veg: p.veg, addedAt: it.addedAt, daysLeft: daysLeft(it, p, now), life: usualLife(p), everyday: !!p.everyday };
    const est = estimate(it, p, now);
    if (est) { row.estimated = est.level; if (p.amount !== "count") row.level = est.level === "out" ? "low" : est.level; }
    if (isOut(it, p)) out.out.push(row);
    else if (p.always) out.always.push(row);
    else { out.byLocation[row.location].push(row); out.total++; }
  }
  const byName = (a, b) => a.name.localeCompare(b.name);
  for (const k of Object.keys(out.byLocation)) out.byLocation[k].sort((a, b) => ((FRESH_ORDER[b.fresh] || 0) - (FRESH_ORDER[a.fresh] || 0)) || byName(a, b));
  out.toCheck = Object.values(out.byLocation).flat().filter(r => r.fresh === "check");
  out.goingOff = Object.values(out.byLocation).flat().filter(r => r.fresh === "now" || r.fresh === "soon").sort((a, b) => (a.fresh === "now" ? -1 : 0) - (b.fresh === "now" ? -1 : 0) || (a.daysLeft ?? 99) - (b.daysLeft ?? 99));
  out.out.sort(byName); out.always.sort(byName);
  return out;
}

/** A short line for the history list, or null for events not shown there. */
export function describe(e, state) {
  const pn = id => state.products.get(id)?.name || "an item";
  const pl = id => state.places.get(id)?.name || "a place";
  switch (e.type) {
    case "product.add": return `New: ${e.product.name} (${LOCATION_NAMES[e.product.location]?.toLowerCase()})`;
    case "product.edit": return `Changed ${pn(e.target)}`;
    case "stock.add": return `Added ${e.n ? e.n + " × " : ""}${pn(e.product)} at ${pl(e.place)}`;
    case "stock.set": return `${pn(e.product)} → ${e.level ?? e.count}`;
    case "stock.move": return `${pn(e.product)} moved to the ${LOCATION_NAMES[e.location]?.toLowerCase()}`;
    case "place.add": return `New place: ${e.place.name}`;
    case "place.rename": return `Renamed a place to ${e.name}`;
    case "kit.set": return "Changed the kit list";
    case "stock.checked": return `${pn(e.product)}: still good`;
    case "stock.useby": return e.date ? "Set a use-by date" : "Cleared a use-by date";
    case "stock.flag": return `${pn(e.product)}: use now`;
    case "meal.logged": return `Cooked: ${e.title || "a meal"}`;
    case "shop.add": return `Shopping list: ${e.name}`;
    case "ingredient.card": return `Card written: ${pn(e.product)}`;
    case "friend.move": return `Notebook: ${e.text}`;
    case "notebook.name": return "Notebook name changed";
    case "card.review": return `Review: ${e.right ? "got" : "missed"} a card`;
    case "plan.coached": return `Your plan "${e.title}" coached as sound`;
    case "coach.model": return "Changed the coaching model";
    case "notebook.recipe": return "Kept a notebook entry as a recipe";
    case "chat.msg": return e.role === "cook" ? `You asked: ${String(e.text).slice(0, 60)}` : null;
    case "cook.portion": return "Portions changed";
    case "pantry.spices": return e.on ? "Herbs and spices: assumed" : "Herbs and spices: tracked";
    case "receipt.scan": return `Receipt${e.store ? ` from ${e.store}` : ""}${e.date ? `, ${e.date}` : ""}: ${e.added} item${e.added === 1 ? "" : "s"} added`;
    case "budget.set": return `AI budget set to £${e.capGbp}`;
    case "recipe.saved": return `Recipe: ${e.recipe?.title || "a recipe"}`;
    case "cook.model": return "Changed the recipe model";
    case "model.compared": return "Compared the recipe models";
    case "cuisines.set": return "Changed the cuisines";
    default: return null;
  }
}
