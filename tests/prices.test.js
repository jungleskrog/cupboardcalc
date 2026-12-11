import { test } from "node:test";
import assert from "node:assert/strict";
import * as P from "../app/js/prices.js";

test("costs come from usage and the price table", () => {
  assert.equal(P.costUsd("claude-haiku-5-5", { input_tokens: 1_000_000, output_tokens: 1_000_000 }), 0.6);
  assert.throws(() => P.costUsd("claude-unknown", {}));
});

test("this month's spend, by kind, against the cap; old months don't count", () => {
  const now = new Date("2026-12-20T12:00:00Z");
  const events = [
    { type: "ai.usage", at: "2026-11-30T12:00:00Z", usd: 100, kind: "receipt" },
    { type: "ai.usage", at: "2026-12-02T12:00:00Z", usd: 2, kind: "receipt" },
    { type: "ai.usage", at: "2026-12-03T12:00:00Z", usd: 3, kind: "recipe" },
  ];
  const b = P.budget(events, now);
  assert.equal(b.spent, 4); assert.equal(b.cap, 5); assert.equal(b.warn, true); assert.equal(b.capped, false);
  assert.equal(Math.round(b.byKind.receipt * 100), 160);
  assert.equal(P.mayCall(b, 1), true); assert.equal(P.mayCall(b, 1.5), false);
  assert.equal(b.backOn, "1 January");
});

test("the cap is a synced setting", () => {
  const b = P.budget([{ type: "budget.set", at: "2026-12-01T00:00:00Z", capGbp: 10 }, { type: "ai.usage", at: "2026-12-02T00:00:00Z", usd: 7, kind: "x" }], new Date("2026-12-05"));
  assert.equal(b.cap, 10); assert.equal(b.capped, false);
});

test("a receipt estimate is about a fifth of a penny", () => {
  const est = P.estimateUsd("claude-haiku-5-5", { images: [{ w: 1000, h: 1150 }, { w: 1000, h: 1150 }, { w: 1000, h: 1150 }], maxOut: 4000 });
  assert.ok(est > 0.001 && est < 0.005, String(est));
  assert.equal(P.fmtGbp(0.0016), "0.2p"); assert.equal(P.fmtGbp(4.2), "£4.20");
});
