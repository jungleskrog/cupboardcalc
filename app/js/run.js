// A cooking session (docs/04 §5, docs/16 step 3b). Pure: the screen asks these functions what to show.
// Timers are stored as the clock time they end, not as a countdown, so they are right again the moment the app is
// looked at after the phone slept or the cook switched apps.
import { schedule } from "./schedule.js";

export function startRun(recipe, now = Date.now(), recipeEventId = null) {
  return { recipe, recipeEventId, startedAt: now, idx: 0, timers: [], cuesDone: [], tasted: [], answered: {}, finished: false };
}

export const plan = run => schedule(run.recipe.steps);
export const step = run => run.recipe.steps[run.idx];

/** Move on: the step being left starts its timer if it has one and it isn't running yet. */
export function next(run, now = Date.now()) {
  const s = step(run);
  const r = { ...run, timers: [...run.timers] };
  if (s?.timer && !r.timers.some(t => t.step === s.id)) r.timers.push(timerFor(s, now));
  if (r.idx < r.recipe.steps.length - 1) r.idx++;
  return r;
}
export const back = run => ({ ...run, idx: Math.max(0, run.idx - 1) });
export const goTo = (run, i) => ({ ...run, idx: Math.max(0, Math.min(run.recipe.steps.length - 1, i)) });

export const timerFor = (s, now) => ({ step: s.id, label: s.timer.label || s.text.split(" ").slice(0, 3).join(" "), endsAt: now + s.timer.minutes * 60e3, minutes: s.timer.minutes, rang: false, cleared: false });
/** Start this step's timer by hand (without moving on). */
export function startTimer(run, now = Date.now()) {
  const s = step(run);
  if (!s?.timer || run.timers.some(t => t.step === s.id)) return run;
  return { ...run, timers: [...run.timers, timerFor(s, now)] };
}
export const addMinute = (run, stepId) => ({ ...run, timers: run.timers.map(t => (t.step === stepId ? { ...t, endsAt: t.endsAt + 60e3, rang: false } : t)) });
export const clearTimer = (run, stepId) => ({ ...run, timers: run.timers.map(t => (t.step === stepId ? { ...t, cleared: true } : t)) });
export const markRang = (run, ids) => ({ ...run, timers: run.timers.map(t => (ids.includes(t.step) ? { ...t, rang: true } : t)) });

/** Timers to show: running ones counting down, finished ones waiting to be cleared. */
export function timers(run, now = Date.now()) {
  return run.timers.filter(t => !t.cleared).map(t => ({ ...t, left: Math.max(0, Math.ceil((t.endsAt - now) / 1000)), done: now >= t.endsAt }));
}
/** Timers that have just finished and haven't rung yet. */
export const toRing = (run, now = Date.now()) => run.timers.filter(t => !t.cleared && !t.rang && now >= t.endsAt).map(t => t.step);

/**
 * Cues due now: a cue belongs to the step that needs it, and shows once the cook has reached the point in the plan
 * where it should be done (lead minutes before that step), going by the step they're on, not the clock: a slow
 * cook isn't rushed, a fast one isn't late.
 */
export function cues(run) {
  const p = plan(run);
  const here = p.rows.find(r => r.id === step(run).id)?.start ?? 0;
  return p.cues.filter(c => c.at <= here + 0.01 && !run.cuesDone.includes(c.step)).map(c => ({ step: c.step, text: c.text }));
}
export const doneCue = (run, stepId) => ({ ...run, cuesDone: [...run.cuesDone, stepId] });

/** Minutes of the plan still ahead of the step the cook is on (for "12 min left"). */
export function minutesLeft(run) {
  const p = plan(run);
  const here = p.rows.find(r => r.id === step(run).id)?.start ?? 0;
  return Math.max(0, Math.round(p.total - here));
}

export const mmss = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Record an answer to this step's taste or predict question (once). */
export function answer(run, kind, i) {
  const s = step(run), q = kind === "taste" ? s.taste : s.predict, key = `${kind}:${s.id}`;
  if (!q?.options || (run.answered || {})[key]) return { run, rec: null };
  const rec = { kind, i, right: i === q.answer, map_id: s.map_id || run.recipe.lesson?.map_id || null };
  return { run: { ...run, answered: { ...(run.answered || {}), [key]: rec } }, rec };
}
export const answered = (run, kind) => (run.answered || {})[`${kind}:${step(run).id}`] || null;
export const skipPredict = run => ({ ...run, answered: { ...(run.answered || {}), [`predict:${step(run).id}`]: { kind: "predict", skipped: true } } });

// ---- "Where am I?": the plan by the clock (D82) ----
/** Minutes into the plan by the clock: since starting, minus pauses, minus any "line the plan up with me" shift. */
export function planMinutes(run, now = Date.now()) {
  const paused = (run.pausedTotal || 0) + (run.pausedAt ? now - run.pausedAt : 0);
  return Math.max(0, (now - run.startedAt - paused) / 60e3 - (run.offset || 0));
}
export const pause = (run, now = Date.now()) => (run.pausedAt ? run : { ...run, pausedAt: now });
export const resume = (run, now = Date.now()) => (!run.pausedAt ? run : { ...run, pausedTotal: (run.pausedTotal || 0) + (now - run.pausedAt), pausedAt: null });
/** Re-time the plan from the step the cook is on: the clock now reads that step's planned start. */
export function lineUp(run, now = Date.now()) {
  const here = plan(run).rows.find(r => r.id === step(run).id)?.start ?? 0;
  return { ...run, offset: (run.offset || 0) + (planMinutes(run, now) - here) };
}

/**
 * What the plan says at this moment: the hands-on step to be doing, things cooking by themselves (with minutes
 * left), the next thing to start, and how far the cook is from the plan (minutes; + behind, − ahead).
 */
export function clock(run, now = Date.now()) {
  const p = plan(run), t = planMinutes(run, now), steps = run.recipe.steps;
  const byId = new Map(steps.map(s => [s.id, s]));
  const active = p.rows.filter(r => r.start <= t + 1e-9 && t < r.end);
  const doing = active.find(r => r.kind === "active") || null;
  const cooking = active.filter(r => r.kind === "waiting").map(r => ({ id: r.id, text: byId.get(r.id).timer?.label || byId.get(r.id).text, left: Math.ceil(r.end - t) }));
  const next = p.rows.filter(r => r.start > t + 1e-9).sort((a, b) => a.start - b.start)[0] || null;
  const mine = p.rows.find(r => r.id === step(run).id);
  const drift = mine ? Math.round(mine.end < t ? t - mine.end : mine.start > t ? -(mine.start - t) : 0) : 0;
  return {
    minutes: t, total: p.total, done: t >= p.total, paused: !!run.pausedAt,
    doing: doing && { id: doing.id, index: steps.findIndex(s => s.id === doing.id), text: byId.get(doing.id).text, left: Math.ceil(doing.end - t) },
    cooking, next: next && { id: next.id, text: byId.get(next.id).text, in: Math.ceil(next.start - t) }, drift,
  };
}
