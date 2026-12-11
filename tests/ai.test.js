import { test } from "node:test";
import assert from "node:assert/strict";
import { callJson, AiUnavailable, API_VERSION } from "../app/js/ai.js";

const reply = (status, body) => async () => ({ status, ok: status < 400, json: async () => body });
const ok = data => reply(200, { content: [{ type: "thinking", thinking: "" }, { type: "text", text: JSON.stringify(data) }], stop_reason: "end_turn", usage: { input_tokens: 5000, output_tokens: 2000 } });
const base = { key: "sk-test", events: [], model: "claude-haiku-5-5", system: "s", content: [], schema: {}, estUsd: 0.002, kind: "receipt" };

test("a call returns the parsed reply and records what it cost", async () => {
  const rec = [];
  const r = await callJson({ ...base, http: ok({ lines: [] }), record: async (t, d) => rec.push([t, d]) });
  assert.deepEqual(r.data, { lines: [] });
  assert.equal(rec[0][0], "ai.usage");
  assert.ok(Math.abs(rec[0][1].usd - 0.0015) < 1e-9);
});

test("the request carries the version, the browser header and the schema", async () => {
  let sent;
  await callJson({ ...base, http: async (url, opts) => { sent = opts; return ok({})(); }, record: async () => {} });
  assert.equal(sent.headers["anthropic-version"], API_VERSION);
  assert.equal(sent.headers["anthropic-dangerous-direct-browser-access"], "true");
  const body = JSON.parse(sent.body);
  assert.equal(body.output_config.format.type, "json_schema");
  assert.equal(body.temperature, undefined);
});

test("no key, or the cap reached: no call is made", async () => {
  let called = false;
  const http = async () => { called = true; };
  await assert.rejects(callJson({ ...base, key: "", http, record: async () => {} }), AiUnavailable);
  const events = [{ type: "ai.usage", at: new Date().toISOString(), usd: 6.3, kind: "x" }];
  await assert.rejects(callJson({ ...base, events, http, record: async () => {} }), /paused until/);
  assert.equal(called, false);
});

test("a refused key, a busy API and a malformed reply give plain messages", async () => {
  const rec = async () => {};
  await assert.rejects(callJson({ ...base, http: reply(401, { error: { message: "invalid x-api-key" } }), record: rec }), /didn't accept the API key/);
  await assert.rejects(callJson({ ...base, http: reply(529, {}), record: rec }), /busy/);
  await assert.rejects(callJson({ ...base, http: reply(200, { content: [{ type: "text", text: "not json" }], usage: { input_tokens: 1, output_tokens: 1 } }), record: rec }), /expected shape/);
  await assert.rejects(callJson({ ...base, http: reply(200, { content: [], stop_reason: "max_tokens", usage: {} }), record: rec }), /cut short/);
});

test("a billed reply is recorded even when it's unusable", async () => {
  const rec = [];
  await assert.rejects(callJson({ ...base, http: reply(200, { content: [{ type: "text", text: "{" }], usage: { input_tokens: 100, output_tokens: 10 } }), record: async (t, d) => rec.push(d) }));
  assert.equal(rec.length, 1);
});

test("if the API refuses the schema as too complex, it asks once more in plain JSON mode", async () => {
  const calls = [];
  const http = async (url, opts) => { const body = JSON.parse(opts.body); calls.push(body);
    if (body.output_config.format) return { status: 400, ok: false, json: async () => ({ error: { message: "The compiled grammar is too large, which would cause performance issues." } }) };
    return { status: 200, ok: true, json: async () => ({ content: [{ type: "text", text: 'Here you go: {"a": 1}' }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5 } }) }; };
  const r = await callJson({ ...base, http, record: async () => {} });
  assert.deepEqual(r.data, { a: 1 });
  assert.equal(calls.length, 2); assert.equal(calls[1].output_config.format, undefined); assert.match(calls[1].system, /matches this JSON Schema/);
});
