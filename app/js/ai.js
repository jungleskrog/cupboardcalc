// Every call to Claude goes through here (docs/05 §6): the key lookup, the cap check, the call, the checks on
// the reply's shape, and the ledger entry. No other file calls the API.
//
// Plain fetch rather than Anthropic's SDK: CupboardCalc loads no third-party code (the browser origin is shared, D16) and
// has no build step. The browser-access header is the one Anthropic's API allows for direct browser calls
// (checked 2026-12-10: its CORS reply lists anthropic-dangerous-direct-browser-access). Acceptable here only
// because the key is the cook's own, on their own devices (docs/05 §3).
import { costUsd, budget, mayCall, fmtGbp, toGbp } from "./prices.js";

export const API = "https://api.anthropic.com/v1/messages";
export const API_VERSION = "2026-10-21";

export class AiUnavailable extends Error {}   // no key, capped, offline: the cook sees the message as it is

/**
 * One structured call.
 *   key, events            — the API key and the event log (for the cap)
 *   model, system, content — the request (content: an array of content blocks)
 *   schema                 — JSON schema for the reply (structured outputs)
 *   estUsd                 — the cautious estimate checked against the cap first
 *   kind                   — what it was for, kept in the ledger (receipt, recipe, …)
 *   record(type, data)     — appends the ai.usage event
 * Returns { data, usage, usd }.
 */
export async function callJson({ key, events, model, system, content, schema, maxTokens = 8000, effort = "low", estUsd, kind, record, http = fetch }) {
  if (!key) throw new AiUnavailable("Add your Anthropic API key in Settings › AI first.");
  const b = budget(events);
  if (b.capped || !mayCall(b, estUsd)) throw new AiUnavailable(`AI is paused until ${b.backOn}: this month's ${fmtGbp(b.cap)} is used (${fmtGbp(b.spent)}). Everything else works as normal.`);
  if (typeof navigator !== "undefined" && navigator.onLine === false) throw new AiUnavailable("You're offline. Try again when you have a connection.");

  const send = async strict => {
    try {
      return await http(API, {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": API_VERSION, "anthropic-dangerous-direct-browser-access": "true" },
        body: JSON.stringify(strict
          ? { model, max_tokens: maxTokens, system, messages: [{ role: "user", content }], output_config: { effort, format: { type: "json_schema", schema } } }
          : { model, max_tokens: maxTokens, messages: [{ role: "user", content }], output_config: { effort },
              system: `${system}\n\nReply with ONLY one JSON object (no other text, no code fences) that matches this JSON Schema exactly:\n${JSON.stringify(schema)}` }),
      });
    } catch {
      throw new AiUnavailable("Couldn't reach Anthropic. Check the connection and try again.");
    }
  };
  let res = await send(true);
  let body = await res.json().catch(() => ({}));
  let strict = true;
  // Safety net: if the API refuses the schema as too complex, ask once more in plain JSON mode. The app's own checks
  // validate the reply either way (D71).
  if (res.status === 400 && /grammar|schema/i.test(body.error?.message || "") && !body.usage) {
    strict = false; res = await send(false); body = await res.json().catch(() => ({}));
  }
  if (body.usage) {   // anything billed is recorded, even if the reply turns out unusable
    const usd = costUsd(model, body.usage);
    await record("ai.usage", { kind, model, usd, in: body.usage.input_tokens || 0, out: body.usage.output_tokens || 0 });
  }
  if (res.status === 401) throw new AiUnavailable("Anthropic didn't accept the API key. Check it in Settings › AI.");
  if (res.status === 429 || res.status === 529) throw new AiUnavailable("Anthropic is busy right now. Try again in a minute.");
  if (!res.ok) throw new Error(body.error?.message || `Anthropic answered ${res.status}`);
  if (body.stop_reason === "refusal") throw new Error("Claude declined to read this.");
  if (body.stop_reason === "max_tokens") throw new Error("The reply was cut short. Try a clearer or shorter photo.");
  const text = (body.content || []).filter(c => c.type === "text").map(c => c.text).join("");
  let data;
  try { data = JSON.parse(strict ? text : text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)); } catch { throw new Error("Claude's reply wasn't in the expected shape."); }
  return { data, usage: body.usage, usd: body.usage ? costUsd(model, body.usage) : 0, gbp: body.usage ? toGbp(costUsd(model, body.usage)) : 0 };
}
