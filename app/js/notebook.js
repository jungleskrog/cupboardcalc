// The friend's notebook (docs/02 §7, docs/18 §7, D55). Pure. The cook pastes recipes and tips the friend sent;
// Haiku pulls out her "moves" (templates, swaps, rules of thumb); the cook keeps the ones that are right.
// Her name and her words are the cook's data (synced through their own Drive), never in the repo (D21).
//
// Events:  notebook.name { name }    notebook.add { title, text }    friend.move { source, kind, text, applies_to, map_id }

export const KINDS = ["template", "swap", "rule", "base", "technique"];

export const NOTE_SYSTEM = `A home cook saved recipes and tips a friend sent them. Pull out her "moves": the reusable ideas a learner can carry to other meals.
kind: template (a dish shape she riffs on, e.g. her lasagnas), swap (put this in place of that), rule (a rule of thumb, e.g. "always finish beans with something sharp"), base (how she starts dishes), technique (how she does something).
text: the move in one short sentence, in her spirit: keep her wording where you can, never invent what she didn't say. applies_to: what it's about, in a few words ("lasagna", "beans", "pasta sauces"). map_id: the matching idea from the cooking map (exactly as listed), or null.
Only moves that would suit a vegetarian (skip anything that needs meat or fish). title: a short name for what she sent. If there's nothing reusable, return no moves.`;
export const NOTE_SCHEMA = { type: "object", additionalProperties: false, required: ["title", "moves"], properties: {
  title: { type: "string" },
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
  return { title: String(raw?.title || "Something she sent").trim().slice(0, 60), moves: moves.slice(0, 12) };
}

/** The notebook from the log: her name, what was added, and the moves kept. */
export function notebook(events, undone = new Set()) {
  let name = "";
  const sources = new Map(), moves = [];
  for (const e of events) {
    if (undone.has(e.id)) continue;
    if (e.type === "notebook.name") name = String(e.name || "").trim();
    if (e.type === "notebook.add") sources.set(e.id, { id: e.id, title: e.title, at: e.at, moves: [] });
    if (e.type === "friend.move") { const m = { id: e.id, source: e.source, kind: e.kind, text: e.text, applies_to: e.applies_to, map_id: e.map_id }; moves.push(m); sources.get(e.source)?.moves.push(m); }
  }
  return { name, label: name ? `${name}'s` : "Your friend's", sources: [...sources.values()].reverse(), moves };
}

/** Her moves as Claude sees them, numbered so a step can point to one. */
export const moveLines = moves => moves.map((m, i) => `${i}. [${m.kind}${m.applies_to ? `, ${m.applies_to}` : ""}] ${m.text}`);
