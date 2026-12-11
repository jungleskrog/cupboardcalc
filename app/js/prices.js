// What the AI costs, and the monthly budget (D7, D13). Pure. Prices are Anthropic list prices per million tokens,
// from the Claude API reference cached 2026-11-03 (docs/05 §4): re-check there before relying on them. A price
// change is an edit here and nowhere else.

export const PRICES = {
  "claude-haiku-5-5": { in: 0.10, out: 0.50, cacheRead: 0.01, cacheWrite: 0.125 },
  "claude-sonnet-5-5": { in: 2, out: 10, cacheRead: 0.10, cacheWrite: 2.5 },
  "claude-opus-5-5": { in: 4, out: 20, cacheRead: 0.20, cacheWrite: 5 },
};
export const GBP_PER_USD = 0.80;            // fixed, slightly high so the spend in pounds is never understated
export const DEFAULT_CAP_GBP = 5;
export const WARN_SHARE = 0.8;

/** Dollars for one call, from the usage block Anthropic returns. */
export function costUsd(model, usage = {}) {
  const p = PRICES[model];
  if (!p) throw new Error(`No price for ${model}`);
  return ((usage.input_tokens || 0) * p.in + (usage.output_tokens || 0) * p.out
    + (usage.cache_read_input_tokens || 0) * p.cacheRead + (usage.cache_creation_input_tokens || 0) * p.cacheWrite) / 1e6;
}
export const toGbp = usd => usd * GBP_PER_USD;
export const fmtGbp = gbp => (gbp < 0.995 ? `${Math.max(0, Math.round(gbp * 100 * 10) / 10)}p` : `£${gbp.toFixed(2)}`);

const monthKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

/** This month's spend and the cap, from the (synced) event log. */
export function budget(events, now = new Date()) {
  const m = monthKey(now);
  let cap = DEFAULT_CAP_GBP, usd = 0;
  const byKind = {};
  for (const e of events) {
    if (e.type === "budget.set" && e.capGbp > 0) cap = +e.capGbp;
    if (e.type === "ai.usage" && monthKey(new Date(e.at)) === m) { usd += e.usd || 0; byKind[e.kind] = (byKind[e.kind] || 0) + toGbp(e.usd || 0); }
  }
  const spent = toGbp(usd);
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  return { spent, cap, left: Math.max(0, cap - spent), share: spent / cap, byKind, warn: spent >= cap * WARN_SHARE, capped: spent >= cap,
    backOn: next.toLocaleDateString("en-GB", { day: "numeric", month: "long" }) };
}

/** May a call estimated at `estUsd` go ahead? */
export const mayCall = (b, estUsd) => b.spent + toGbp(estUsd) <= b.cap;

/** A cautious estimate before the call: images ≈ width × height / 750 tokens each. */
export function estimateUsd(model, { textTokens = 1500, images = [], maxOut = 4000 }) {
  const imgTokens = images.reduce((s, { w, h }) => s + Math.ceil((w * h) / 750), 0);
  return costUsd(model, { input_tokens: textTokens + imgTokens, output_tokens: maxOut });
}
