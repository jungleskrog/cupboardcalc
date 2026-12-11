// When each step of a recipe happens (docs/04 §3). Pure.
// One cook: hands-on ("active") steps happen one after another, in the recipe's order; "waiting" steps (simmering,
// baking) run by themselves alongside. A step starts when the steps it comes after have finished and, if it's
// hands-on, when the cook is free. Cues fire their lead time before the step that needs them.

/** Steps in an order where each comes after its dependencies; throws on a loop or an unknown id. */
export function ordered(steps) {
  const byId = new Map(steps.map(s => [s.id, s]));
  const out = [], state = new Map();
  const visit = (s, path) => {
    if (state.get(s.id) === "done") return;
    if (state.get(s.id) === "doing") throw new Error(`The steps go round in a loop (${[...path, s.id].join(" → ")}).`);
    state.set(s.id, "doing");
    for (const a of s.after || []) {
      if (!byId.has(a)) throw new Error(`Step ${s.id} comes after a step that doesn't exist (${a}).`);
      visit(byId.get(a), [...path, s.id]);
    }
    state.set(s.id, "done"); out.push(s);
  };
  for (const s of steps) visit(s, []);
  return out;
}

export function schedule(steps) {
  const times = new Map();
  let cookFree = 0;
  for (const s of ordered(steps)) {
    let start = Math.max(0, ...(s.after || []).map(a => times.get(a).end));
    if (s.kind === "active") start = Math.max(start, cookFree);
    const end = start + Math.max(0, +s.minutes || 0);
    if (s.kind === "active") cookFree = end;
    times.set(s.id, { start, end });
  }
  // lanes for the picture: the cook's own work on lane 0, each overlapping wait on the first free lane after it
  const lanesEnd = [0];
  const rows = steps.map(s => ({ id: s.id, kind: s.kind, ...times.get(s.id) }));
  for (const r of [...rows].sort((a, b) => a.start - b.start)) {
    if (r.kind === "active") { r.lane = 0; continue; }
    let lane = lanesEnd.findIndex((end, i) => i > 0 && end <= r.start);
    if (lane < 0) { lane = lanesEnd.length; lanesEnd.push(0); }
    lanesEnd[lane] = r.end; r.lane = lane;
  }
  const cues = steps.filter(s => s.cue).map(s => ({ step: s.id, text: s.cue.text, at: Math.max(0, times.get(s.id).start - (+s.cue.lead_minutes || 0)) }))
    .sort((a, b) => a.at - b.at);
  return { rows, total: Math.max(0, ...rows.map(r => r.end)), cues, lanes: lanesEnd.length };
}
