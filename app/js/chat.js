// Talking about a meal (D86): a short conversation after cooking (thread = the meal's id) or while cooking
// (thread = "cook:<recipe event id>"). Pure. Messages are synced events: chat.msg { thread, role: "cook" | "ai", text, map_id }.

export const CHAT_SYSTEM = `You're a friendly, practical cooking coach for a vegetarian home cook who is learning to cook by intuition. They're talking to you about a meal, during or after cooking.
Answer what they actually asked, honestly and briefly (two to five sentences). If something went wrong, say what most likely caused it and how to avoid it next time. If they're mid-cook, give the fix for right now first. Teach the idea behind it in plain words. Only suggest vegetarian things and what's in their kitchen (or common basics). British English, no preamble.
map_id: the idea from the cooking map your answer is mostly about (exactly as listed), or "" if none.`;
export const CHAT_SCHEMA = { type: "object", additionalProperties: false, required: ["reply", "map_id"], properties: { reply: { type: "string" }, map_id: { type: "string" } } };

/** The recipe in a compact, readable form for the coach. */
export function recipeText(r) {
  if (!r) return "(no recipe: a meal cooked without the app)";
  return `${r.title} (${r.cuisine}, ${r.people} × ${r.nights} night${r.nights > 1 ? "s" : ""})\nIngredients: ${r.ingredients.map(i => `${i.name} ${i.amount}`).join("; ")}\nSteps:\n${r.steps.map((s, i) => `${i + 1}. ${s.text} (${s.minutes} min)`).join("\n")}`;
}

export function chatText({ recipe, meal = null, stepIndex = null, history, stockLines, mapList }) {
  return `The meal:\n${recipeText(recipe)}\n${meal ? `After cooking they rated it ${meal.rating ? `${meal.rating}/5` : "(no rating)"}${meal.note ? ` and wrote: "${meal.note}"` : ""}.\n` : ""}${stepIndex != null ? `They're cooking it now, on step ${stepIndex + 1}.\n` : ""}
Their kitchen (id | name | amount | where):\n${stockLines.join("\n") || "(nothing listed)"}
\nThe cooking map (id | name):\n${mapList.join("\n")}
\nThe conversation so far:\n${history.map(m => `${m.role === "cook" ? "Cook" : "You"}: ${m.text}`).join("\n")}`;
}

export function checkChat(raw, map) {
  const reply = String(raw?.reply || "").trim().slice(0, 1200);
  return reply ? { reply, map_id: map?.byId.has(raw.map_id) ? raw.map_id : null } : null;
}

/** Messages per thread, oldest first. The meal's reflection reply (D62) opens its thread. */
export function thread(events, undone, id) {
  const out = [];
  for (const e of events) {
    if (undone.has(e.id)) continue;
    if (e.type === "meal.reflection" && e.meal === id) out.push({ role: "ai", text: e.reply, map_id: e.map_id, at: e.at });
    if (e.type === "chat.msg" && e.thread === id) out.push({ role: e.role, text: e.text, map_id: e.map_id || null, at: e.at });
  }
  return out;
}
