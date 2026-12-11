import { test } from "node:test";
import assert from "node:assert/strict";
import * as Run from "../app/js/run.js";

const st = (id, minutes, kind, after, extra = {}) => ({ id, text: `Step ${id} text here`, minutes, kind, after, timer: null, cue: null, why: null, taste: null, ...extra });
const recipe = { title: "Test", steps: [
  st("s1", 5, "active", []),
  st("s2", 10, "waiting", ["s1"], { timer: { minutes: 10, label: "Beans simmer" } }),
  st("s3", 4, "active", [], { cue: { text: "Kettle on", lead_minutes: 3 } }),
  st("s4", 2, "active", ["s2", "s3"], { cue: { text: "Warm the plates", lead_minutes: 0 } }) ] };
const T0 = 1_000_000;

test("moving on from a step with a timer starts it; going back doesn't restart it", () => {
  let r = Run.startRun(recipe, T0);
  r = Run.next(r, T0 + 60e3);            // leave s1
  r = Run.next(r, T0 + 120e3);           // leave s2: its timer starts now
  assert.equal(r.idx, 2);
  assert.equal(r.timers.length, 1); assert.equal(r.timers[0].endsAt, T0 + 120e3 + 600e3);
  r = Run.back(r); r = Run.next(r, T0 + 300e3);
  assert.equal(r.timers.length, 1);
});

test("timers count from the clock (right after sleep), ring once, can be extended and cleared", () => {
  let r = Run.startTimer(Run.goTo(Run.startRun(recipe, T0), 1), T0);
  assert.equal(Run.timers(r, T0 + 30e3)[0].left, 570);
  assert.deepEqual(Run.toRing(r, T0 + 599e3), []);
  assert.deepEqual(Run.toRing(r, T0 + 3600e3), ["s2"]);          // the phone slept for an hour
  r = Run.markRang(r, ["s2"]);
  assert.deepEqual(Run.toRing(r, T0 + 3600e3), []);
  assert.equal(Run.timers(r, T0 + 3600e3)[0].done, true);
  r = Run.addMinute(r, "s2"); assert.equal(r.timers[0].rang, false);
  r = Run.clearTimer(r, "s2"); assert.equal(Run.timers(r, T0).length, 0);
});

test("cues show by where the cook is in the plan, and once", () => {
  let r = Run.startRun(recipe, T0);
  // plan: s1 0-5, s2 5-15 (waiting), s3 5-9 (cook free after s1), s4 15-17; kettle cue at 2, plates cue at 15
  assert.deepEqual(Run.cues(r), []);
  r = Run.goTo(r, 1);   // s2 starts at 5 ≥ 2: the kettle cue is due
  assert.deepEqual(Run.cues(r).map(c => c.text), ["Kettle on"]);
  r = Run.doneCue(r, "s3");
  assert.deepEqual(Run.cues(r), []);
  r = Run.goTo(r, 3);
  assert.deepEqual(Run.cues(r).map(c => c.text), ["Warm the plates"]);
});

test("minutes left follow the step, and times read as m:ss", () => {
  let r = Run.startRun(recipe, T0);
  assert.equal(Run.minutesLeft(r), 17);
  assert.equal(Run.minutesLeft(Run.goTo(r, 3)), 2);
  assert.equal(Run.mmss(222), "3:42");
});
