import { test } from "node:test";
import assert from "node:assert/strict";
import * as Cmp from "../app/js/compare.js";

test("five different requests, each with its own cuisine", () => {
  const s = Cmp.situations(["Korean", "Greek", "Thai", "Indian", "Mexican"]);
  assert.equal(s.length, 5);
  assert.deepEqual(s.map(x => x.cuisine), ["Korean", "Greek", "Thai", "Indian", "Mexican"]);
  assert.equal(s[1].opts.quick && s[1].opts.protein, true);
  assert.equal(s[3].opts.nights, 2); assert.equal(s[4].opts.cheap, "cheap");
});

test("the estimate: typically under a pound, at most under £2, and Opus is the biggest part", () => {
  const e = Cmp.estimate();
  assert.ok(e.typical.gbp > 0.4 && e.typical.gbp < 1, String(e.typical.gbp));
  assert.ok(e.most.gbp > e.typical.gbp && e.most.gbp < 2, String(e.most.gbp));
  assert.ok(e.byModel["claude-opus-5-5"] > e.byModel["claude-sonnet-5-5"] && e.byModel["claude-sonnet-5-5"] > e.byModel["claude-haiku-5-5"]);
});

test("the blind order is a fixed shuffle of all three", () => {
  const a = Cmp.blindOrder(42), b = Cmp.blindOrder(42);
  assert.deepEqual(a, b); assert.deepEqual([...a].sort(), [...Cmp.MODEL_IDS].sort());
  const orders = new Set([1, 2, 3, 4, 5, 6, 7, 8].map(n => Cmp.blindOrder(n).join()));
  assert.ok(orders.size > 1);
});

const round = (good, best, failed = []) => ({ recipes: Object.fromEntries(Cmp.MODEL_IDS.map(m => [m, failed.includes(m) ? { error: "x", gbp: 0.01 } : { recipe: {}, gbp: m.includes("opus") ? 0.1 : m.includes("sonnet") ? 0.05 : 0.003 }])),
  judged: { best, good: Object.fromEntries(Cmp.MODEL_IDS.map(m => [m, good.includes(m)])) } });

test("the cheapest model that's good enough 4 times in 5 wins, even if a dearer one was 'best' more", () => {
  const H = "claude-haiku-5-5", S = "claude-sonnet-5-5", O = "claude-opus-5-5";
  const rounds = [round([H, S, O], O), round([H, S, O], O), round([H, S, O], S), round([H, S, O], O), round([S, O], O)];
  const s = Cmp.summary(rounds);
  assert.equal(s.pick, H);
  assert.equal(s.list.find(x => x.model === O).best, 4);
});

test("if the cheap one falls short, the next one up is picked; a failed check isn't good enough", () => {
  const H = "claude-haiku-5-5", S = "claude-sonnet-5-5", O = "claude-opus-5-5";
  const rounds = [round([S, O], S, [H]), round([S, O], S), round([H, S, O], O), round([S, O], S), round([H, S, O], S)];
  assert.equal(Cmp.summary(rounds).pick, S);
  assert.equal(Cmp.summary(rounds).list.find(x => x.model === H).failed, 1);
});

test("everything must be judged before the reveal", () => {
  const H = "claude-haiku-5-5";
  assert.equal(Cmp.allJudged([round([H], H)]), true);
  assert.equal(Cmp.allJudged([{ recipes: round([H], H).recipes, judged: { best: H, good: { [H]: true } } }]), false);
});
