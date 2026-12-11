// Reading receipts (docs/03 §2, docs/15). Pure: the prompt and schema, the checks on Claude's reply, the receipt
// dictionary, matching lines to products, and the events a reviewed receipt becomes.
import { LOCATION_NAMES, productId, normalName, newProduct, addStock } from "./kitchen.js";

export const MODEL = "claude-haiku-5-5";

export const SYSTEM = `You read photos of UK supermarket receipts (mostly Aldi) for a vegetarian cook's kitchen app.
The photo may come as several overlapping pieces, top to bottom: a line cut across two pieces appears in both, so list it once.
List every purchased item line, in order. Ignore totals, subtotals, payment, change, card, VAT, points and offer summaries.
For each item:
- printed: the item text exactly as printed (keep the receipt's abbreviations and capitals), without price, quantity or the trailing tax letter.
- qty: how many were bought (a separate "2 x 0.89" line belongs to the item above it); 1 if not shown.
- weight_kg: for items sold by weight ("0.612 kg @ ..."), else null.
- price: the line total in pounds, else null.
- guess: your best reading of the abbreviation for the cook to confirm:
  name: a plain short product name in British English ("Spicy bean burgers", "Greek-style yoghurt");
  kind: "food", "not_food" (bags, cleaning, toiletries) or "meat_or_fish";
  location: where it is usually kept at home: fridge, freezer, cupboard or side (bread, fruit, onions, potatoes);
  counted: true if people count it (tins, eggs, burgers, wraps, single vegetables), false if it's used up gradually (cheese, yoghurt, rice, oil, a bag of spinach);
  per_pack: how many countable things one purchase holds (eggs: often 6; burgers: 2 or 4; 1 for most), 1 if not counted;
  needs_veg_check: true for hard cheeses that may use animal rennet (Parmesan, Grana Padano, Pecorino, some Gorgonzola or Manchego) or anything else a vegetarian should check;
  sure: true if the abbreviation is clear to you.
If part of the receipt is unreadable, set unreadable to true and list what you can.`;

const nul = t => ({ anyOf: [{ type: t }, { type: "null" }] });
export const SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["store", "date", "total", "unreadable", "lines"],
  properties: {
    store: nul("string"), date: nul("string"), total: nul("number"), unreadable: { type: "boolean" },
    lines: { type: "array", items: { type: "object", additionalProperties: false,
      required: ["printed", "qty", "weight_kg", "price", "guess"],
      properties: {
        printed: { type: "string" }, qty: { type: "integer" }, weight_kg: nul("number"), price: nul("number"),
        guess: { type: "object", additionalProperties: false,
          required: ["name", "kind", "location", "counted", "per_pack", "needs_veg_check", "sure"],
          properties: { name: { type: "string" }, kind: { enum: ["food", "not_food", "meat_or_fish"] }, location: { enum: ["fridge", "freezer", "cupboard", "side"] },
            counted: { type: "boolean" }, per_pack: { type: "integer" }, needs_veg_check: { type: "boolean" }, sure: { type: "boolean" } } },
      } } },
  },
};

const clampInt = (n, lo, hi, d) => (Number.isFinite(+n) ? Math.min(hi, Math.max(lo, Math.round(+n))) : d);
const str = (s, max = 60) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** The dictionary key for a printed line: capitals, single spaces, no price, quantity or tax letter. */
export function receiptKey(printed) {
  return String(printed || "").toUpperCase().replace(/£?\s*-?\d+\.\d\d\s*[A-Z]?\s*$/, "").replace(/^\d+\s*[X@]\s*/, "")
    .replace(/[^A-Z0-9%&'.\/ -]/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Checks Claude's reply before anything is shown (the quality bar: the AI proposes, the app validates).
 * Returns { receipt, dropped } — never throws on odd content, only on a reply with no lines array at all.
 */
export function checkReading(raw) {
  if (!raw || !Array.isArray(raw.lines)) throw new Error("The reading had no item lines.");
  const dropped = [];
  const merged = new Map();
  for (const l of raw.lines) {
    const key = receiptKey(l?.printed);
    if (!key || key.length < 2) { dropped.push(l?.printed || "(blank)"); continue; }
    const g = l.guess || {};
    const line = {
      key, printed: str(l.printed, 50), qty: clampInt(l.qty, 1, 50, 1),
      weightKg: Number.isFinite(+l.weight_kg) && +l.weight_kg > 0 && +l.weight_kg < 30 ? +l.weight_kg : null,
      price: Number.isFinite(+l.price) && Math.abs(+l.price) < 500 ? Math.round(+l.price * 100) / 100 : null,
      guess: {
        name: str(g.name) || str(l.printed, 40),
        kind: ["food", "not_food", "meat_or_fish"].includes(g.kind) ? g.kind : "food",
        location: LOCATION_NAMES[g.location] ? g.location : "cupboard",
        counted: !!g.counted, perPack: g.counted ? clampInt(g.per_pack, 1, 48, 1) : 1,
        vegCheck: !!g.needs_veg_check, sure: !!g.sure,
      },
    };
    if (merged.has(key)) merged.get(key).qty = Math.min(50, merged.get(key).qty + line.qty);   // the same thing bought twice
    else merged.set(key, line);
  }
  const date = /^\d{4}-\d\d-\d\d$/.test(raw.date || "") ? raw.date : null;
  return { receipt: { store: str(raw.store, 40) || null, date, total: Number.isFinite(+raw.total) && raw.total !== null ? Math.round(+raw.total * 100) / 100 : null,
    unreadable: !!raw.unreadable, lines: [...merged.values()] }, dropped };
}

/** The receipt dictionary from the event log: key → { product | null (ignore), perPack }. Latest answer wins. */
export function dictionary(events, undone = new Set()) {
  const d = new Map();
  for (const e of events) if (e.type === "receipt.map" && !undone.has(e.id)) d.set(e.key, { product: e.product ?? null, perPack: e.perPack || 1 });
  return d;
}

/**
 * Sorts the lines: known (straight in), skipped (ignored or meat/fish) and questions (new), each with what CupboardCalc will do.
 */
export function matchLines(receipt, dict, products) {
  const known = [], skipped = [], questions = [];
  for (const line of receipt.lines) {
    const m = dict.get(line.key);
    if (m && m.product === null) { skipped.push({ line, why: "ignored" }); continue; }
    if (m && products.has(m.product)) { known.push({ line, product: m.product, perPack: m.perPack }); continue; }
    if (!m && line.guess.kind === "meat_or_fish") { skipped.push({ line, why: "not vegetarian" }); continue; }
    const existing = products.get(productId(line.guess.name)) || [...products.values()].find(p => normalName(p.name) === normalName(line.guess.name)) || null;
    questions.push({ line, answer: {
      ignore: line.guess.kind === "not_food",
      name: existing ? existing.name : line.guess.name, existing: existing?.id || null,
      location: existing ? existing.location : line.guess.location,
      counted: existing ? existing.amount === "count" : line.guess.counted,
      perPack: line.guess.perPack, vegCheck: existing ? existing.veg === "check" : line.guess.vegCheck,
    } });
  }
  return { known, skipped, questions };
}

/** How much one line adds: a count (qty × pack) for counted products, else null (the level goes to full). */
export const amountFor = (qty, perPack, counted) => (counted ? qty * (perPack || 1) : null);

/**
 * The events a reviewed receipt becomes (as [type, data]): new products, dictionary entries, stock for the place,
 * and the scan record. `answers` are the question answers as edited by the cook.
 */
export function receiptEvents({ receipt, matched, answers, place, products, usd = 0 }) {
  const out = [], made = new Set();
  matched.questions.forEach((q, i) => {
    const a = answers[i];
    if (a.ignore) { out.push(["receipt.map", { key: q.line.key, product: null }]); return; }
    const name = str(a.name) || q.line.guess.name;
    const pid = a.existing || productId(name);
    if (!products.has(pid) && !made.has(pid)) {
      out.push(newProduct({ name, location: a.location, amount: a.counted ? "count" : "level", pack: a.counted ? a.perPack : null, veg: a.vegCheck ? "check" : "yes" }));
      made.add(pid);
    }
    out.push(["receipt.map", { key: q.line.key, product: pid, perPack: a.counted ? a.perPack : 1 }]);
    out.push(addStock(place, pid, amountFor(q.line.qty, a.perPack, a.counted)));
  });
  for (const k of matched.known) {
    const counted = products.get(k.product)?.amount === "count";
    out.push(addStock(place, k.product, amountFor(k.line.qty, k.perPack, counted)));
  }
  out.push(["receipt.scan", { store: receipt.store, date: receipt.date, total: receipt.total, lines: receipt.lines.length,
    added: matched.known.length + answers.filter(a => !a.ignore).length, usd }]);
  return out;
}

/** Was this receipt (same date and total) added before? */
export const seenBefore = (events, receipt) => !!(receipt.date && receipt.total != null)
  && events.some(e => e.type === "receipt.scan" && e.date === receipt.date && e.total === receipt.total);

/** Cutting a tall photo into pieces Claude can read without shrinking (pure maths; the canvas work is in main). */
export function tiles(width, height, { maxW = 1000, tileH = 1150, overlap = 80 } = {}) {
  const scale = Math.min(1, maxW / width);
  const w = Math.round(width * scale), h = Math.round(height * scale);
  const out = [];
  for (let y = 0; y < h; y += tileH - overlap) {
    const th = Math.min(tileH, h - y);
    out.push({ y, h: th });
    if (y + th >= h) break;
  }
  return { scale, w, h, tiles: out };
}
