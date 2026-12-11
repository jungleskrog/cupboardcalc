// HTML for the screens, from the approved mockups (docs/13). Pure string builders: the controller (main.js)
// owns state and events.
import { esc, ago, SPROUT } from "./ui.js";
import { LOCATIONS, LOCATION_NAMES, LEVELS, KIT, STARTERS, kitchenView, describe, usualLife, daysLeft, isOut as isOutItem } from "./kitchen.js";
import { guessLocation } from "./quickadd.js";
import { APP_VERSION } from "./config.js";
import { fmtGbp } from "./prices.js";
import { countWords } from "./foods.js";
import { CUISINES, MODELS, PORTIONS } from "./cook.js";
import { schedule } from "./schedule.js";
import * as Run from "./run.js";
import * as Cmp from "./compare.js";
import { KIND_NAMES, LEVEL_NAMES, nextStep } from "./learn.js";

const LEVEL_BARS = { full: 3, some: 2, low: 1, out: 0 };
const bars = level => `<div class="lvl ${level === "low" ? "low" : ""}" aria-label="${level}">${[1, 2, 3].map(i => `<b class="${i <= LEVEL_BARS[level] ? "" : "e"}"></b>`).join("")}</div>`;
const amountOf = r => (r.amount === "count" ? `<span class="count">${esc(countWords(r.count, r.unit))}</span>` : bars(r.level));

function row(r) {
  const acts = r.amount === "count"
    ? `<button data-act="minus">−1</button><button data-act="out" class="o">Out</button>`
    : `<button data-act="low">Low</button><button data-act="out" class="o">Out</button>`;
  const left = r.daysLeft != null && r.life <= 14 ? (r.daysLeft <= 0 ? "" : ` · ${r.daysLeft} day${r.daysLeft === 1 ? "" : "s"} left`) : "";
  const note = r.fresh === "now" ? `<small class="usenow">Use now</small>` : r.fresh === "check" ? `<small class="soon">Still good?</small>` : r.fresh ? `<small class="soon">Use soon${left}</small>`
    : r.estimated ? `<small class="est">${r.amount === "count" && (r.estimated === "low" || r.estimated === "out") ? "probably low" : r.estimated === "out" ? "probably run out" : "everyday · estimated"}</small>`
    : left ? `<small>${left.slice(3)}</small>` : r.veg === "check" ? `<small>check: vegetarian?</small>` : "";
  return `<div class="item" data-pid="${esc(r.id)}"><div class="it-main"><span class="nm">${esc(r.name)}${note}</span>${amountOf(r)}</div><div class="acts">${acts}</div></div>`;
}

export function kitchenHeader({ places, place, mac }) {
  const opts = [...places.values()].map(p => `<option value="${esc(p.id)}"${p.id === place ? " selected" : ""}>${esc(p.name)}</option>`).join("");
  return `
    <header class="khead">
      <div class="brand phone-only">${SPROUT}CupboardCalc</div>
      <h1 class="mac-only">Kitchen</h1>
      <div class="row tight">
        <input id="ksearch" class="search mac-only" placeholder="Search the kitchen…  ⌘K" autocomplete="off" value="">
        <label class="pillsel"><select id="place" aria-label="Kitchen">${opts}</select></label>
        <button class="btn small-btn mac-only" data-action="quickadd">＋ Add</button>
      </div>
    </header>
    <form id="usedform" class="usedbar"><input id="usedtext" autocomplete="off" placeholder="Used something? e.g. toast and 2 eggs" maxlength="200"><button class="btn small-btn">Done</button></form>
    <button class="linkbtn cookedlink" data-action="icooked">Cooked a whole meal without CupboardCalc? Log it</button>
    <div id="budgetnote"></div>
    <div id="klist"></div>
    <button class="fab phone-only" data-action="quickadd">＋ Add</button>`;
}

export function kitchenList(state, place, { filter = "", now = Date.now(), shop = [], inspire = null, inspiring = false, aiReady = false } = {}) {
  const v = kitchenView(state, place, now, filter);
  const check = v.toCheck.length && !filter ? `<button class="glance" data-action="fridgecheck">
      <div class="spread"><b>${v.toCheck.length} thing${v.toCheck.length > 1 ? "s" : ""} to check</b><span class="small quiet">20 sec</span></div>
      <div class="small quiet">Past their usual life. Still good?</div>
      <div class="chips">${v.toCheck.slice(0, 6).map(r => `<span class="chip">${esc(r.name)}</span>`).join("")}</div></button>` : "";
  const shopping = filter ? "" : `<section class="locsec wide shop"><h2 class="s">Shopping list <em>${shop.length}</em></h2>
    <div class="loc">${shop.map(i => `<div class="item shopitem"><div class="it-main"><label class="check"><input type="checkbox" data-shopdone="${esc(i.key)}"> ${esc(i.name)}</label><small class="quiet">${esc(i.why)}</small></div></div>`).join("")}
      <div class="pad"><button class="linkbtn" data-action="shopcheck">About to shop? Quick check of the everyday things</button></div>
      <form id="shopform" class="addrow pad"><input id="shopadd" placeholder="Add to the list" maxlength="60"><button class="btn small-btn">Add</button></form></div>
    <div class="inspire">${inspiring ? `<p class="small quiet">Thinking of something new to try…</p>` : inspire?.length ? inspire.map(i => `<div class="card insp"><b>${esc(i.ingredient)}</b> <span class="small">${esc(i.why)}</span>
        <div class="small quiet">Opens up: ${esc(i.meals.join(" · "))}</div><button class="linkbtn" data-inspireadd="${esc(i.ingredient)}">Add to the list</button></div>`).join("")
      : `<button class="linkbtn" data-action="inspire"${aiReady ? "" : " disabled"}>✨ Inspire me: something unusual to try at Aldi</button>`}</div></section>`;
  const firstRun = !state.setup && state.products.size === 0 && !filter;
  const setup = firstRun ? `
    <section class="card setup">
      <h2 class="cardh">Set up your kitchen</h2>
      <p class="small quiet">Tick what's always in the cupboard. These are assumed to be there until you say they've run out.</p>
      <div class="chips" id="starters">${STARTERS.map(n => `<button class="pill on" data-starter="${esc(n)}">${esc(n)}</button>`).join("")}</div>
      <div class="row"><button class="btn" data-action="starters">Add these</button><button class="btn ghost" data-action="skipsetup">Skip</button></div>
    </section>` : "";
  const cols = LOCATIONS.map(([k, label]) => {
    const rows = v.byLocation[k];
    return `<section class="locsec${rows.length ? "" : " empty"}"><h2 class="s">${label} <em>${rows.length}</em></h2>
      <div class="loc">${rows.map(row).join("") || `<div class="item emptyrow quiet small">Nothing here${filter ? " that matches" : ""}</div>`}</div></section>`;
  }).join("");
  const always = v.always.length ? `<section class="locsec wide"><h2 class="s">Always there <em>${v.always.length}</em></h2>
    <div class="chips">${v.always.map(r => `<button class="chip" data-pid="${esc(r.id)}">${esc(r.name)}</button>`).join("")}</div>
    <p class="small quiet">Tap one when it runs out.</p></section>` : "";
  const out = v.out.length ? `<details class="locsec wide outs"><summary><h2 class="s">Out <em>${v.out.length}</em></h2></summary>
    <div class="loc">${v.out.map(r => `<div class="item" data-pid="${esc(r.id)}"><div class="it-main"><span class="nm">${esc(r.name)}<small>${esc(LOCATION_NAMES[r.location])}</small></span><span class="small quiet">out</span></div></div>`).join("")}</div></details>` : "";
  const nothing = !firstRun && !v.total && !v.always.length && !v.out.length && !filter
    ? `<section class="card"><p class="quiet">Nothing in this kitchen yet. Tap <b>＋ Add</b> and type what you've got, like "2 aubergines, feta, a dozen eggs".</p></section>` : "";
  const going = v.goingOff?.length && !filter ? `<div class="goingoff"><b>Going off soon:</b> ${v.goingOff.slice(0, 6).map(r => `<button class="chip" data-pid="${esc(r.id)}">${esc(r.name)}${r.fresh === "now" ? " (now)" : r.daysLeft > 0 ? ` (${r.daysLeft}d)` : ""}</button>`).join("")}</div>` : "";
  return `${setup}${check}${going}${nothing}<div class="cols4">${cols}</div>${always}${out}${shopping}`;
}

/** The item sheet: amount, where it lives, and its details. */
export function itemSheet(state, place, pid, { card = null, cardBusy = false, aiReady = false } = {}) {
  const p = state.products.get(pid);
  if (!p) return `<p>That item is gone.</p>`;
  const it = state.stock.get(place)?.get(pid) || { count: 0, level: "out" };
  const loc = it.location || p.location;
  const amount = p.amount === "count"
    ? `<div class="spread"><div class="step"><button data-count="-1" aria-label="One less">−</button><b>${it.count}</b><button data-count="1" aria-label="One more">+</button></div>
        <button class="btn ghost small-btn" data-set-count="0">Out</button></div>`
    : `<div class="seg">${LEVELS.map(l => `<button data-level="${l}" class="${it.level === l ? "on" : ""}">${l[0].toUpperCase() + l.slice(1)}</button>`).join("")}</div>`;
  return `
    <h2 class="sheet-title">${esc(p.name)}</h2>
    <p class="small quiet">${esc(state.places.get(place)?.name || "")}${p.always ? " · always there" : ""}${it.addedAt ? ` · in since ${esc(ago(it.addedAt))}` : ""}</p>
    <div class="field">${p.amount === "count" ? `HOW MANY${p.unit ? ` ${esc(p.unit.toUpperCase())}` : ""}` : "HOW MUCH"}</div>${amount}
    <div class="field">WHERE IT LIVES</div>
    <div class="chips">${LOCATIONS.map(([k, l]) => `<button class="pill${k === loc ? " on" : ""}" data-move="${k}">${l}</button>`).join("")}</div>
    ${it.addedAt && !isOutItem(it, p) ? (() => { const dl = daysLeft(it, p, Date.now()); return `<div class="field">USE BY${dl != null ? ` <span class="quiet">· ${dl === 0 ? "today" : `${dl} day${dl === 1 ? "" : "s"} left`}</span>` : ""}</div>
    <div class="spread usebyrow"><button class="pill${it.useNow ? " on" : ""}" data-usenow="${it.useNow ? "0" : "1"}">Use it soon</button>
      <label class="small">Date <input type="date" id="useby" value="${esc(it.useBy || "")}"></label>${it.useBy ? `<button class="linkbtn" data-useby-clear="1">Clear</button>` : ""}</div>`; })() : ""}
    ${card ? `<div class="card ingcard"><p class="small">${esc(card.what)}</p>
        ${card.goes_with.length ? `<p class="small"><b>Goes with:</b> ${esc(card.goes_with.join(", "))}</p>` : ""}
        ${card.cuisines.length ? `<p class="small"><b>Used in:</b> ${esc(card.cuisines.join(", "))}</p>` : ""}
        ${card.how ? `<p class="small"><b>How:</b> ${esc(card.how)}</p>` : ""}${card.veg_note ? `<p class="small soon">${esc(card.veg_note)}</p>` : ""}</div>`
      : cardBusy ? `<p class="small quiet">Writing its card…</p>` : `<button class="linkbtn" data-action="ingcard"${aiReady ? "" : " disabled"}>✨ What is this? What goes with it?</button>`}
    <details class="more"><summary>Details</summary>
      <form id="editform" data-pid="${esc(pid)}">
        <label class="field">NAME<input name="name" value="${esc(p.name)}" maxlength="60"></label>
        <div class="field">KEPT AS</div>
        <div class="seg"><label><input type="radio" name="amount" value="level"${p.amount === "level" ? " checked" : ""}>A level</label><label><input type="radio" name="amount" value="count"${p.amount === "count" ? " checked" : ""}>A count</label></div>
        <div class="two">
          <label class="field">COUNTED AS<input name="unit" value="${esc(p.unit ?? "")}" maxlength="20" placeholder="e.g. tins, bananas"></label>
          <label class="field">ONE BUY ADDS<input name="pack" type="number" min="1" max="99" value="${esc(p.pack ?? "")}" placeholder="1"></label>
        </div><div class="two">
          <label class="field">USUALLY LASTS (DAYS)<input name="freshDays" type="number" min="1" max="999" value="${esc(p.freshDays ?? "")}" placeholder="${usualLife(p) ? `about ${usualLife(p)}` : "keeps"}"></label>
        </div>
        <label class="check"><input type="checkbox" name="always"${p.always ? " checked" : ""}> Always there (assume it's in until it runs out)</label>
        <label class="check"><input type="checkbox" name="everyday"${p.everyday ? " checked" : ""}> Everyday (estimate how much is left from how fast you get through it, instead of logging every use)</label>
        <label class="check"><input type="checkbox" name="vegcheck"${p.veg === "check" ? " checked" : ""}> Check it's vegetarian each time (e.g. a hard cheese)</label>
        <button class="btn ghost">Save details</button>
      </form>
    </details>
    <div class="row end"><button class="btn" data-close>Done</button></div>`;
}

/** Quick add: one line in, a preview of what will happen. */
export function quickAddSheet(placeName) {
  return `
    <h2 class="sheet-title">Add to ${esc(placeName)}</h2>
    <label class="btn scanbtn"><input type="file" id="receiptfile" accept="image/*" hidden>📷 Scan a receipt</label>
    <p class="small quiet center">or type what you've got</p>
    <form id="qaform"><input id="qa" autocomplete="off" autocapitalize="off" placeholder="2 tins chickpeas, half a bag of spinach, frozen peas"></form>
    <div id="qasug" class="chips tight"></div>
    <p class="small quiet">Write it how you'd say it, with commas between things: amounts ("3 tins", "half a bag", "nearly out") and places ("frozen") are understood. <span id="qatidy"></span></p>
    <div id="qaprev"></div>`;
}

export function quickAddPreview(items, choices) {
  if (!items.length) return "";
  const LV = ["full", "some", "low"];
  return `<div class="loc">${items.map((it, i) => {
    const c = choices.get(it.product) || {};
    const loc = it.known ? it.location : c.location || it.location || guessLocation(it.name);
    const amount = it.known ? it.amount : c.amount || it.amount;
    const level = c.level || it.level || "full";
    const always = c.always ?? it.always;
    const adds = amount === "count" ? `+${esc(countWords(it.n || 1, it.unit))}` : esc(level);
    const keeps = it.known ? "" : (() => { const life = it.life ?? usualLife({ name: it.name, location: loc }); return life ? `<small class="keeps">keeps ~${life} day${life === 1 ? "" : "s"}</small>` : `<small class="keeps">keeps</small>`; })();
    return `<div class="qarow" data-i="${i}">
      <div class="spread"><span><b>${esc(it.name[0].toUpperCase() + it.name.slice(1))}</b> ${it.known ? `<small class="quiet">· ${esc(LOCATION_NAMES[loc])}</small>` : `<small class="newtag">new</small>`}</span>
      <span class="small">${adds} ${keeps}</span></div>
      ${it.known ? (amount === "level" ? `<div class="chips tight">${LV.map(l => `<button class="pill${level === l ? " on" : ""}" data-qa-level="${esc(it.product)}:${l}">${l}</button>`).join("")}</div>` : "")
      : `<div class="chips tight">${LOCATIONS.map(([k, l]) => `<button class="pill${k === loc ? " on" : ""}" data-qa-loc="${esc(it.product)}:${k}">${l}</button>`).join("")}</div>
        <div class="chips tight"><button class="pill${amount === "count" ? " on" : ""}" data-qa-amount="${esc(it.product)}:count">Count</button><button class="pill${amount === "level" ? " on" : ""}" data-qa-amount="${esc(it.product)}:level">Level</button>
        ${amount === "level" ? LV.map(l => `<button class="pill soft${level === l ? " on" : ""}" data-qa-level="${esc(it.product)}:${l}">${l}</button>`).join("") : ""}
        <button class="pill${always ? " on" : ""}" data-qa-always="${esc(it.product)}">Always have</button>
        <button class="pill${(c.everyday ?? it.everyday) ? " on" : ""}" data-qa-everyday="${esc(it.product)}">Everyday</button></div>`}
    </div>`;
  }).join("")}</div>
  <div class="row end"><button class="btn" data-action="qasave">Add ${items.length} item${items.length > 1 ? "s" : ""}</button></div>`;
}

export const quickAddSuggestions = list => list.map(f => `<button class="chip${f.mine ? " mine" : ""}" data-sug="${esc(f.name)}">${esc(f.name)}</button>`).join("");

export function budgetNote(b) {
  if (b.capped) return `<div class="banner bad"><b>AI paused until ${esc(b.backOn)}.</b> This month's ${esc(fmtGbp(b.cap))} is used. Everything else works as normal.</div>`;
  if (b.warn) return `<div class="banner"><b>${esc(fmtGbp(b.spent))} of ${esc(fmtGbp(b.cap))}</b> of AI used this month.</div>`;
  return "";
}

export function settingsView({ state, device, syncer, events, snapshots, ai, nb = { name: "", sources: [], moves: [] } }) {
  const st = syncer.stats || {};
  const connected = syncer.status.state !== "off";
  const recent = events.filter(e => !state.undone.has(e.id) && describe(e, state)).slice(-30).reverse();
  return `
    <header class="mhead"><h1>Settings</h1></header>
    <section class="card">
      <h2 class="cardh">This device</h2>
      <label class="field">NAME<input id="devname" value="${esc(device)}" maxlength="30"></label>
      <p class="quiet small">Shown next to changes made here, so you can see which device made them.</p>
    </section>
    <section class="card">
      <h2 class="cardh">Sync with your other device</h2>
      <p class="small" data-sync></p>
      ${connected ? `<p class="quiet small">Google account: ${esc(syncer.account || "connected")}</p>` : `<p class="quiet small">CupboardCalc keeps a full copy on each device and keeps them in step through a hidden CupboardCalc folder in your Google Drive, which only CupboardCalc can see.</p>`}
      <div class="row">
        ${connected ? `<button class="btn" id="syncnow">Sync now</button><button class="btn ghost" id="disconnect">Disconnect this device</button>` : `<button class="btn" id="connect">Connect Google Drive</button>`}
        ${syncer.status.state === "reconnect" ? `<button class="btn" id="connect">Reconnect Google Drive</button>` : ""}
      </div>
      <details class="more"><summary>Sync numbers (for testing)</summary>
        <table class="kv">
          <tr><td>Syncs</td><td>${st.syncs || 0}</td></tr>
          <tr><td>Quiet sign-in renewals</td><td>${st.silentOk || 0}</td></tr>
          <tr><td>Times Google needed a tap</td><td>${st.silentNeedsYou || 0}</td></tr>
          <tr><td>Connects by hand</td><td>${st.interactive || 0}</td></tr>
          <tr><td>Offline moments</td><td>${st.offline || 0}</td></tr>
          <tr><td>Errors</td><td>${st.errors || 0}${st.lastError ? `<br><small class="quiet">${esc(st.lastError)}</small>` : ""}</td></tr>
          <tr><td>Counting since</td><td>${esc(st.since ? new Date(st.since).toLocaleString("en-GB") : "—")}</td></tr>
        </table>
      </details>
    </section>
    <section class="card">
      <h2 class="cardh">AI</h2>
      ${ai.keyTail ? `<p class="small">API key saved on this device (…${esc(ai.keyTail)}). It's never synced or exported.</p>
        <div class="row"><button class="btn ghost" id="removekey">Remove the key from this device</button></div>`
      : `<p class="quiet small">Receipts (and later recipes) use Claude. Paste an Anthropic API key from console.anthropic.com. It stays on this device only: add it on each device.</p>
        <form id="keyform" class="addrow"><input id="apikey" type="password" autocomplete="off" placeholder="sk-ant-…"><button class="btn">Save</button></form>`}
      <div class="budget">
        <div class="spread small"><span>This month: <b>${esc(fmtGbp(ai.budget.spent))}</b> of ${esc(fmtGbp(ai.budget.cap))}</span><span class="quiet">resets ${esc(ai.budget.backOn)}</span></div>
        <div class="progress${ai.budget.warn ? " warn" : ""}"><i style="width:${Math.min(100, Math.round(ai.budget.share * 100))}%"></i></div>
        ${Object.entries(ai.budget.byKind).map(([k, v]) => `<div class="spread small quiet"><span>${esc(k)}</span><span>${esc(fmtGbp(v))}</span></div>`).join("")}
      </div>
      <label class="field">MONTHLY CAP (£)<input id="capgbp" type="number" min="1" max="100" step="1" value="${esc(ai.budget.cap)}"></label>
      <p class="quiet small">When it's reached, AI features stop until the 1st and a notice says so. Shared by both devices. Also set a monthly limit in the Anthropic Console as a second safety net.</p>
    </section>
    <section class="card">
      <h2 class="cardh">Cooking</h2>
      <div class="field">RECIPE MODEL</div>
      <div class="chips">${MODELS.map(([id, label, cost]) => `<button class="pill${ai.model === id ? " on" : ""}" data-model="${id}">${label} <small>${cost}</small></button>`).join("")}</div>
      <p class="quiet small">Haiku until the side-by-side test picks the cheapest one that's good enough. <a href="#/compare">Compare the models</a></p>
      <div class="field">PORTIONS</div>
      <div class="chips">${PORTIONS.map(([k, l, kcal]) => `<button class="pill${ai.portion === k ? " on" : ""}" data-portion="${k}">${l} <small>≈${kcal} kcal</small></button>`).join("")}</div>
      <label class="field">ABOUT YOU (OPTIONAL, STAYS IN YOUR OWN DATA)<input id="aboutme" value="${esc(ai.about || "")}" maxlength="120" placeholder="e.g. tall, active, always hungry"></label>
      <div class="field">HERBS AND SPICES</div>
      <div class="chips"><button class="pill${ai.spices ? " on" : ""}" data-spices>We have plenty of herbs and spices</button></div>
      <p class="quiet small">On: recipes may use any common dried herb or spice without it being in your kitchen. Fresh herbs are still tracked.</p>
      <div class="field">COACHING MODEL (PLAN IT YOURSELF)</div>
      <div class="chips">${MODELS.map(([id, label]) => `<button class="pill${ai.coachModel === id ? " on" : ""}" data-coachmodel="${id}">${label}</button>`).join("")}</div>
      <div class="field">CUISINES IN THE ROTATION</div>
      <div class="chips">${[...new Set([...CUISINES, ...ai.cuisines])].map(c => `<button class="pill${ai.cuisines.includes(c) ? " on" : ""}" data-cuisine="${esc(c)}">${esc(c)}</button>`).join("")}</div>
      <form id="cuisineform" class="addrow"><input id="newcuisine" placeholder="Add a cuisine" maxlength="30"><button class="btn">Add</button></form>
    </section>
    <section class="card">
      <h2 class="cardh">Notebook</h2>
      <p class="quiet small">Recipes and tips from a friend who cooks by intuition. Paste what she sent; her moves are pulled out for you to keep. Her name and words stay in your own data, never anywhere public.</p>
      <label class="field">HER NAME (SHOWN AS "…'S RULE")<input id="friendname" value="${esc(nb.name)}" maxlength="30" placeholder="optional"></label>
      <a class="btn ghost" href="#/notebook">Open the notebook${nb.sources.length ? ` (${nb.recipes.length} recipe${nb.recipes.length === 1 ? "" : "s"}, ${nb.sources.length} in all)` : ""}</a>
    </section>
    <section class="card">
      <h2 class="cardh">Places</h2>
      ${[...state.places.values()].map(p => `<label class="field"><input data-place-name="${esc(p.id)}" value="${esc(p.name)}" maxlength="40"></label>`).join("")}
      <form id="placeform" class="addrow"><input id="newplace" placeholder="Add a place, e.g. a second kitchen" maxlength="40"><button class="btn">Add</button></form>
    </section>
    <section class="card">
      <h2 class="cardh">Kitchen kit</h2>
      <p class="quiet small">Recipes only use what you have.</p>
      <div class="chips">${KIT.map(([k, l]) => `<button class="pill${state.kit.includes(k) ? " on" : ""}" data-kit="${k}">${l}</button>`).join("")}</div>
    </section>
    <section class="card">
      <h2 class="cardh">Recent changes</h2>
      ${recent.length ? `<ul class="hist">${recent.map(e => `<li><span>${esc(describe(e, state))}<small>${esc(e.device)} · ${esc(ago(e.at))}</small></span><button class="linkbtn" data-undo-id="${esc(e.id)}">Undo</button></li>`).join("")}</ul>` : `<p class="quiet small">Nothing yet.</p>`}
    </section>
    <section class="card">
      <h2 class="cardh">Your data</h2>
      <p class="quiet small">${events.length} changes stored on this device · ${snapshots} safety copies.</p>
      <div class="row"><button class="btn ghost" id="export">Download everything</button>
        <label class="btn ghost">Restore from a file<input type="file" id="restore" accept="application/json,.json" hidden></label></div>
      <p class="quiet small">Restoring adds back anything in the file that's missing here. It never deletes.</p>
    </section>
    <p class="quiet small center">CupboardCalc ${esc(APP_VERSION)}</p>`;
}

export function laterView(title, text) {
  return `<header class="mhead"><h1>${esc(title)}</h1></header><section class="card"><p class="quiet">${esc(text)}</p></section>`;
}

// ---- the receipt review (mockups 2 and M2) ----
const LOCS = LOCATIONS;
function questionCard(q, a, i, n) {
  return `
    <div class="card qcard">
      <div class="spread small quiet"><span>Question ${i + 1} of ${n}</span>${q.line.guess.sure ? "" : `<span class="soon">CupboardCalc's not sure</span>`}</div>
      <div class="field">PRINTED ON THE RECEIPT</div>
      <div class="receiptline">${esc(q.line.printed)}${q.line.qty > 1 ? ` ×${q.line.qty}` : ""}${q.line.price != null ? `<span>${q.line.price.toFixed(2)}</span>` : ""}</div>
      <div class="field">WHAT IS IT?</div>
      <input id="rqname" value="${esc(a.name)}" maxlength="60"${a.ignore ? " disabled" : ""}>
      ${a.existing ? `<p class="small quiet">Already in your kitchen as <b>${esc(a.name)}</b>.</p>` : ""}
      <div class="chips tight"><button class="pill${a.ignore ? " on" : ""}" data-rq-ignore>Not food: ignore always</button></div>
      ${a.ignore ? "" : `
      <div class="field">WHERE DOES IT LIVE?</div>
      <div class="chips">${LOCS.map(([k, l]) => `<button class="pill${a.location === k ? " on" : ""}" data-rq-loc="${k}">${l}</button>`).join("")}</div>
      <div class="field">KEPT AS</div>
      <div class="chips"><button class="pill${a.counted ? " on" : ""}" data-rq-counted="1">A count</button><button class="pill${a.counted ? "" : " on"}" data-rq-counted="0">A level</button></div>
      ${a.counted ? `<div class="field">HOW MANY IN A PACK?</div><div class="step"><button data-rq-pack="-1">−</button><b>${a.perPack}</b><button data-rq-pack="1">+</button></div>` : ""}
      <div class="field">VEGETARIAN?</div>
      <div class="chips"><button class="pill${a.vegCheck ? "" : " on"}" data-rq-veg="0">Yes</button><button class="pill${a.vegCheck ? " on" : ""}" data-rq-veg="1">Check each time</button></div>`}
      <p class="small quiet">Remembered for next time: this line won't be asked again.</p>
      <div class="row end">${i > 0 ? `<button class="btn ghost" data-rq-back>‹ Back</button>` : ""}<button class="btn" data-rq-next>${i + 1 < n ? "Save and next" : "Done"}</button></div>
    </div>`;
}

export function receiptView(p, { placeName, products, seen }) {
  if (!p) return `<header class="mhead"><h1>Receipt</h1></header><section class="card"><p class="quiet">No receipt being read. Use ＋ Add › Scan a receipt.</p></section>`;
  if (p.reading) return `<header class="mhead"><h1>Reading your receipt…</h1></header><section class="card"><div class="spinner"></div><p class="quiet center">Usually 5–20 seconds.</p></section>`;
  if (p.error) return `<header class="mhead"><h1>Receipt</h1></header><section class="card"><p>${esc(p.error)}</p><div class="row"><button class="btn ghost" data-rq-cancel>Close</button></div></section>`;
  const { receipt, matched, answers, idx } = p;
  const n = matched.questions.length;
  const name = pid => products.get(pid)?.name || pid;
  const adds = (qty, perPack, counted) => (counted ? `+${qty * (perPack || 1)}` : "full");
  const rows = [
    ...matched.known.map(k => `<tr><td class="mono">${esc(k.line.printed)}</td><td>${esc(name(k.product))}</td><td>${esc(LOCATION_NAMES[products.get(k.product)?.location] || "")}</td><td><span class="count">${adds(k.line.qty, k.perPack, products.get(k.product)?.amount === "count")}</span></td></tr>`),
    ...matched.questions.map((q, i) => { const a = answers[i]; return `<tr class="${i >= idx ? "ask" : ""}"><td class="mono">${esc(q.line.printed)}</td><td>${a.ignore ? `<span class="quiet">ignored always</span>` : `<b>${esc(a.name)}</b>${i >= idx ? "?" : ""}`}</td><td>${a.ignore ? "" : esc(LOCATION_NAMES[a.location])}</td><td>${a.ignore ? "" : `<span class="count">${adds(q.line.qty, a.perPack, a.counted)}</span>`}</td></tr>`; }),
    ...matched.skipped.map(sk => `<tr><td class="mono quiet">${esc(sk.line.printed)}</td><td class="quiet" colspan="3">${sk.why === "ignored" ? "ignored always" : "skipped: not vegetarian"}</td></tr>`),
  ].join("");
  const adding = matched.known.length + answers.filter(a => !a.ignore).length;
  const panel = idx < n ? questionCard(matched.questions[idx], answers[idx], idx, n) : `
    <div class="card qcard">
      <h2 class="sheet-title">Ready</h2>
      <p>${adding} item${adding === 1 ? "" : "s"} go into <b>${esc(placeName)}</b>${matched.skipped.length ? `, ${matched.skipped.length} skipped` : ""}.</p>
      ${seen ? `<div class="banner"><b>This receipt looks already added</b> (same date and total). Add it again?</div>` : ""}
      ${receipt.unreadable ? `<div class="banner">Part of the photo was hard to read. Check the list, and add anything missing with quick add.</div>` : ""}
      ${p.dropped?.length ? `<p class="small quiet">Left out ${p.dropped.length} unreadable line${p.dropped.length === 1 ? "" : "s"}.</p>` : ""}
      <div class="row end"><button class="btn ghost" data-rq-cancel>Discard</button>${n ? `<button class="btn ghost" data-rq-back>‹ Back</button>` : ""}<button class="btn" data-rq-save>Add to kitchen</button></div>
    </div>`;
  return `
    <header class="mhead"><h1>${esc(receipt.store || "Receipt")}${receipt.date ? ` · ${esc(new Date(receipt.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" }))}` : ""}</h1></header>
    <p class="small quiet rsum">${matched.known.length + matched.skipped.length} of ${receipt.lines.length} lines matched${n ? ` · ${n} to answer` : ""} · read for ${esc(fmtGbp(p.gbp || 0))}</p>
    <div class="rgrid">
      <div class="rpanel">${panel}</div>
      <div class="card rtable"><table class="rt"><tr><th>Printed</th><th>Is</th><th>Goes to</th><th>Adds</th></tr>${rows}</table></div>
    </div>`;
}

// ---- Cook (mockups 3, 4, M3) ----
export function cookView({ opts, next, useSoon, session, ai, placeName, places, place, nb = null }) {
  const pill = (k, label) => `<button class="pill${opts[k] ? " on" : ""}" data-opt="${k}">${label}</button>`;
  const seg = (attr, vals, cur) => `<div class="seg">${vals.map(([v, l]) => `<button data-${attr}="${v}" class="${String(cur) === String(v) ? "on" : ""}">${l}</button>`).join("")}</div>`;
  const opt = [...places.values()].map(p => `<option value="${esc(p.id)}"${p.id === place ? " selected" : ""}>${esc(p.name)}</option>`).join("");
  const loading = session?.phase === "ideas" || session?.phase === "recipe";
  const ideas = session?.ideas?.length ? `
      <div class="spread ideas-head"><b>Three ideas</b><button class="linkbtn" data-action="moreideas"${loading ? " disabled" : ""}>None of these? Three more</button></div>
      <div class="ideas3">${session.ideas.map((i, n) => `
        <button class="idea${session.picked === n ? " pick" : ""}" data-idea="${n}">
          <div class="cu">${esc(i.cuisine)} · ${i.minutes} min · ${i.nights} night${i.nights > 1 ? "s" : ""}</div>
          <h3>${esc(i.title)}</h3><div class="small quiet">${esc(i.one_line)}</div>
          ${i.to_buy.length ? `<div class="small buy">To buy: ${esc(i.to_buy.join(", "))}</div>` : ""}
          ${i.lesson ? `<span class="lesson">Lesson · ${esc(i.lesson)}</span>` : ""}
        </button>`).join("")}</div>
      ${session.gbp != null ? `<p class="small quiet">Ideas cost ${esc(fmtGbp(session.gbp))}.</p>` : ""}
      <button class="btn wide" data-action="writerecipe"${loading ? " disabled" : ""}>Cook ${session.picked != null ? `the ${["first", "second", "third"][session.picked]} one` : "this"}</button>` : "";
  const status = loading ? `<div class="card center"><div class="spinner"></div><p class="quiet">${session.phase === "ideas" ? "Thinking of three ideas…" : "Writing the full recipe and checking it…"}</p></div>`
    : session?.error ? `<div class="banner bad">${esc(session.error)}</div>` : "";
  return `
    <header class="khead"><h1>Cook</h1><label class="pillsel"><select id="place" aria-label="Kitchen">${opt}</select></label></header>
    ${budgetNote(ai.budget)}
    ${ai.run ? `<a class="banner resume" href="#/cooking"><b>Carry on cooking:</b> ${esc(ai.run.recipe.title)} · step ${ai.run.idx + 1} of ${ai.run.recipe.steps.length} ›</a>` : ""}
    <div class="cookgrid">
      <div class="cookopts">
        <button class="btn makemeal" data-action="makemeal"${!ai.ready || loading ? " disabled" : ""}>Make me a meal</button>
        <p class="small quiet">${!ai.hasKey ? "Add your API key in Settings › AI to start." : `Next in the rotation: <b class="ink">${esc(next.cuisine)}</b>${next.lastCooked ? `, last cooked ${esc(new Date(next.lastCooked).toLocaleDateString("en-GB", { day: "numeric", month: "short" }))}` : ", not cooked yet"}.${useSoon.length ? ` Using ${esc(useSoon.slice(0, 2).join(" and "))} first.` : ""}`}</p>
        <h2 class="s">This time</h2>
        <div class="chips">${pill("quick", "Quick")}${pill("light", "Light")}${pill("protein", "High protein")}${pill("soon", "Use it soon")}</div>
        <h2 class="s">Cheap ↔ rich</h2>${seg("cheap", [["cheap", "Cheap"], ["normal", "Normal"], ["rich", "Rich"]], opts.cheap)}
        <h2 class="s">People · nights</h2>
        <div class="spread"><div><div class="step"><button data-people="-1">−</button><b>${opts.people}</b><button data-people="1">+</button></div><div class="small quiet">people</div></div>
          <div class="nightseg">${seg("nights", [["1", "1"], ["2", "2"], ["3", "3"], ["auto", "Auto"]], opts.nights)}<div class="small quiet">nights</div></div></div>
        <h2 class="s">Anything else</h2>
        <input id="cooktext" value="${esc(opts.text || "")}" maxlength="200" placeholder='e.g. "Korean", "use the black garlic"'>
        <h2 class="s">Or</h2>
        <div class="row"><a class="btn ghost" href="#/plan">I'll plan it</a><a class="btn ghost" href="#/journal">Cook again</a>${nb?.recipes.length ? `<a class="btn ghost" href="#/notebook">${esc(nb.label)} recipes</a>` : ""}</div>
      </div>
      <div class="cookideas">${status}${ideas}</div>
    </div>`;
}

export function recipeView(session, { products, avail = null, friendLabel = "Your friend's" }) {
  const r = session?.recipe;
  if (!r) return `<header class="mhead"><h1>Recipe</h1></header><section class="card"><p class="quiet">No recipe yet. Use Make me a meal on the Cook tab.</p></section>`;
  let sch = null; try { sch = schedule(r.steps); } catch {}
  const total = sch ? sch.total : r.total_minutes || 1;
  const laneNames = ["You"];
  const bars = sch ? sch.rows.map(row => { const s = r.steps.find(x => x.id === row.id); return `<div class="gbar ${row.kind}" style="left:${(row.start / total) * 100}%;width:${Math.max(1.5, ((row.end - row.start) / total) * 100)}%;top:${row.lane * 22}px" title="${esc(s.text)}">${(row.end - row.start) / total >= 0.15 ? esc(s.timer?.label || s.text.split(" ").slice(0, 3).join(" ")) : ""}</div>`; }).join("") : "";
  return `
    <header class="mhead"><h1 class="rtitle">${esc(r.title)}</h1></header>
    ${avail?.some(i => i.status === "missing" || i.status === "short") ? `<div class="banner">Some of this isn't in the kitchen now (marked below). Swap it, buy it, or cook it anyway.</div>` : ""}
    <p class="small quiet rsum">${esc(r.cuisine)} · ${Math.round(total)} min · ${r.people} ${r.people === 1 ? "person" : "people"} · ${r.nights} night${r.nights > 1 ? "s" : ""}${session.gbp != null ? ` · written for ${esc(fmtGbp(session.gbp))}` : ""}</p>
    <div class="card lessoncard">${r.lesson.map_id ? `<a class="lesson" href="#/map/${esc(r.lesson.map_id)}">Lesson · ${esc(r.lesson.name)} ›</a>` : `<span class="lesson">Lesson · ${esc(r.lesson.name)}</span>`}<p class="small">${esc(r.lesson.why)}</p></div>
    ${(session.notes || []).map(n => `<div class="banner">${esc(n)}</div>`).join("")}
    <div class="recipegrid">
      <section class="card"><h2 class="cardh">You'll use</h2>
        ${(avail || r.ingredients).map(i => `<div class="ing"><span>${esc(i.name)}${i.to_buy ? ` <small class="buy">to buy</small>` : ""}${i.status === "missing" ? ` <small class="miss">not in the kitchen</small>` : i.status === "short" ? ` <small class="miss">only ${i.have} left</small>` : ""}</span><span class="quiet">${esc(i.amount)}${i.use?.share && i.product_id ? ` <small>· ${esc(i.use.share)} of yours</small>` : ""}</span></div>`).join("")}
        ${r.storage ? `<p class="small quiet">Keeps ${esc(r.storage.days)} days in the ${esc(r.storage.where)}. ${esc(r.storage.reheat)}</p>` : ""}
        ${r.ingredients.some(i => i.to_buy) ? `<button class="linkbtn" data-action="buyall">Add what's to buy to the shopping list</button>` : ""}
      </section>
      <section class="card"><h2 class="cardh">How it runs</h2>
        <div class="gantt" style="height:${(sch?.lanes || 1) * 22}px">${bars}</div>
        <p class="small quiet">${sch ? `${Math.round(total)} minutes${sch.lanes > 1 ? `, up to ${sch.lanes} things on at once` : ""}. Green is you; grey cooks by itself.` : ""}</p>
      </section>
    </div>
    <section class="card"><h2 class="cardh">Steps</h2>
      <ol class="steps">${r.steps.map(s => `<li>
        <div class="spread"><span>${esc(s.text)}</span><span class="small quiet nowrap">${s.minutes} min</span></div>
        ${s.detail ? `<details class="howto"><summary>How</summary><ol>${s.detail.map(d => `<li>${esc(d)}</li>`).join("")}</ol></details>` : ""}
        ${s.cue ? `<div class="small cuechip">⏰ ${esc(s.cue.text)}</div>` : ""}
        ${s.friend ? `<div class="small herrule"><span class="friend">${esc(friendLabel)} rule</span> ${esc(s.friend.text)}</div>` : ""}
        ${s.why ? `<div class="why"><b>Why?</b> ${esc(s.why)}${s.map_id ? ` <a class="maplink" href="#/map/${esc(s.map_id)}">on the map ›</a>` : ""}</div>` : ""}
        ${s.taste ? `<div class="taste"><b>Taste:</b> ${esc(s.taste.do)} <span class="quiet">Notice: ${esc(String(s.taste.notice).replace(/^notice:?\s*/i, ""))}</span></div>` : ""}
      </li>`).join("")}</ol>
    </section>
    <div class="row end">${session.fromJournal ? `<a class="btn ghost" href="#/journal">‹ Journal</a>` : `<a class="btn ghost" href="#/cook">‹ Back to ideas</a>`}<button class="btn" data-action="startcook">Start cooking</button></div>`;
}

// ---- the cooking screen (mockups 5, 6, M4) ----
export function cookingView(run, now = Date.now(), { wake, friendLabel = "Your friend's" } = {}) {
  if (!run) return `<section class="card"><p>Nothing cooking. <a href="#/cook">Make me a meal</a>.</p></section>`;
  const r = run.recipe, s = Run.step(run), n = r.steps.length, p = Run.plan(run);
  const ck = Run.clock(run, now), here = Math.min(ck.minutes, p.total), total = p.total || 1;
  const laneLabel = i => (i === 0 ? "You" : `Pan ${i}`);
  const lanes = Array.from({ length: p.lanes }, (_, i) => `<div class="lane" style="top:${i * 24}px"><span>${laneLabel(i)}</span></div>`).join("");
  const bars = p.rows.map(row => { const st = r.steps.find(x => x.id === row.id); const w = (row.end - row.start) / total;
    return `<div class="cbar ${row.kind}${st.id === s.id ? " now" : ""}${r.steps.indexOf(st) < run.idx ? " past" : ""}" style="left:${(row.start / total) * 100}%;width:${Math.max(1.2, w * 100)}%;top:${row.lane * 24}px">${w >= 0.12 ? esc(st.timer?.label || st.text.split(" ").slice(0, 3).join(" ")) : ""}</div>`; }).join("");
  const tms = Run.timers(run, now);
  const cueList = Run.cues(run);
  return `
    <div class="cooking">
      <div class="ctop"><span>Step ${run.idx + 1} of ${n} · ${Run.minutesLeft(run)} min left</span><span>${wake ? "Screen stays on" : ""}<button class="pill askbtn" data-action="askcook">Ask</button><button class="xbtn" data-action="leavecook" aria-label="Leave">✕</button></span></div>
      <div class="ctitle mac-only">${esc(r.title)} <span class="quiet small">· <span class="kbd">space</span> next · <span class="kbd">←</span> back · <span class="kbd">esc</span> leave</span></div>
      <div class="clanes" style="height:${p.lanes * 24}px">${lanes}<div class="cbars">${bars}<div class="cnow" style="left:${(here / total) * 100}%"></div></div></div>
      <div class="card whereami">
        <div class="spread"><b>${Math.floor(ck.minutes)} min in</b><span class="small quiet">of about ${Math.round(ck.total)}${ck.paused ? " · paused" : ""}</span>
          <button class="pill" data-action="${ck.paused ? "resumecook" : "pausecook"}">${ck.paused ? "Resume" : "Pause"}</button></div>
        ${ck.done ? `<p class="small">That's the planned time. Finish when it's ready.</p>` : `
        ${ck.doing ? `<p class="small">The plan says: <b>${esc(ck.doing.text)}</b> <span class="quiet">(${ck.doing.left} min left)</span>${ck.doing.index !== run.idx ? ` <button class="linkbtn" data-action="gotoplan">Go to it</button>` : ""}</p>` : ""}
        ${ck.cooking.length ? `<p class="small">Cooking: ${ck.cooking.map(c => `${esc(c.text)} <span class="quiet">(${c.left} min left)</span>`).join(" · ")}</p>` : ""}
        ${ck.next ? `<p class="small quiet">Next: ${esc(ck.next.text)}, in ${ck.next.in} min</p>` : ""}
        ${Math.abs(ck.drift) >= 2 && !(ck.drift < 0 && Run.timers(run, now).some(t => !t.done && (s.after || []).includes(t.step))) ? `<p class="small">You're about ${Math.abs(ck.drift)} min ${ck.drift > 0 ? "behind" : "ahead of"} the plan. That's fine. <button class="linkbtn" data-action="lineup">Line the plan up with me</button></p>` : ""}`}
      </div>
      <div class="cgrid">
        <ol class="csteps mac-only">${r.steps.map((x, i) => `<li class="${i < run.idx ? "done" : i === run.idx ? "now" : ""}" data-goto="${i}"><b>${i < run.idx ? "✓" : i + 1}</b>${esc(x.text)}</li>`).join("")}</ol>
        <div class="cmain">
          ${tms.length ? `<div class="ctimers">${tms.map(t => `<div class="ctimer${t.done ? " done" : ""}"><b>${t.done ? "Done" : Run.mmss(t.left)}</b><small>${esc(t.label)}</small>
            <span class="tbtns">${t.done ? `<button data-tclear="${esc(t.step)}">OK</button>` : ""}<button data-tplus="${esc(t.step)}">+1 min</button></span></div>`).join("")}</div>` : ""}
          ${cueList.map(c => `<div class="cue"><span>${esc(c.text)}</span><button data-cuedone="${esc(c.step)}">Done</button></div>`).join("")}
          ${tms.filter(t => !t.done && (s.after || []).includes(t.step)).map(t => `<div class="banner waitfor">Wait for <b>${esc(t.label)}</b>: ${Run.mmss(t.left)} to go. Tidy up or get the next things ready meanwhile.</div>`).join("")}
          ${s.predict && !Run.answered(run, "predict") ? `<div class="card predict"><div class="tastehead">Before you read on</div><p class="pq">${esc(s.predict.question)}</p>
            <div class="chips">${s.predict.options.map((o, i) => `<button class="pill" data-pans="${i}">${esc(o)}</button>`).join("")}</div>
            <button class="linkbtn" data-action="pskip">Skip</button></div>` : `
          ${(() => { const a = Run.answered(run, "predict"); return a && !a.skipped ? `<div class="small ${a.right ? "ok" : "miss"}">${a.right ? "✓ Yes" : `Not quite: ${esc(s.predict.options[s.predict.answer])}`}</div>` : ""; })()}
          ${s.taste ? `<div class="tastehead">Taste checkpoint</div>` : ""}
          <div class="stepbig">${esc(s.text)}</div>`}
          ${s.detail && !(s.predict && !Run.answered(run, "predict")) ? ((run.hinted || []).includes(s.id) ? `<ol class="howlist">${s.detail.map(d => `<li>${esc(d)}</li>`).join("")}</ol>`
            : `<button class="linkbtn showhow" data-action="hint">Show how</button>`) : ""}
          ${s.timer && !run.timers.some(t => t.step === s.id) ? `<button class="btn ghost tstart" data-action="starttimer">Start the ${s.timer.minutes} min timer now</button>` : ""}
          ${s.why && !(s.predict && !Run.answered(run, "predict")) ? `<div class="why"><b>Why?</b> ${esc(s.why)}</div>` : ""}
          ${s.friend && !(s.predict && !Run.answered(run, "predict")) ? `<div class="card herrule"><span class="friend">${esc(friendLabel)} rule</span> ${esc(s.friend.text)}</div>` : ""}
          ${s.taste && !(s.predict && !Run.answered(run, "predict")) ? `<div class="taste big"><b>${esc(s.taste.do)}</b>
            ${s.taste.options ? (() => { const a = Run.answered(run, "taste");
              return a ? `<div class="small ${a.right ? "ok" : "miss"}">${a.right ? "✓ Yes" : `Most people notice: ${esc(s.taste.options[s.taste.answer])}`}</div><div class="quiet">${esc(String(s.taste.notice).replace(/^notice:?\s*/i, ""))}</div>`
                : `<div class="quiet">What changed?</div><div class="chips">${s.taste.options.map((o, i) => `<button class="pill" data-tans="${i}">${esc(o)}</button>`).join("")}</div>`; })()
            : `<div class="quiet">Notice: ${esc(String(s.taste.notice).replace(/^notice:?\s*/i, ""))}</div>${run.tasted.includes(s.id) ? `<div class="small ok">Tasted ✓</div>` : `<button class="btn ghost small-btn" data-action="tasted">I tasted it</button>`}`}</div>` : ""}
          <div class="nav2"><button class="btn ghost" data-action="stepback"${run.idx === 0 ? " disabled" : ""}>‹ Back</button>
            ${run.idx < n - 1 ? `<button class="btn" data-action="stepnext">Next step</button>` : `<button class="btn" data-action="finishcook">Finish</button>`}</div>
          <p class="small quiet">${s.minutes} min · ${s.kind === "waiting" ? "cooks by itself" : "hands on"}</p>
        </div>
      </div>
    </div>`;
}


// ---- finishing (mockup 7) and the Journal ----
const STARS = n => [1, 2, 3, 4, 5].map(i => `<button class="star${i <= (n || 0) ? " on" : ""}" data-star="${i}" aria-label="${i} star${i > 1 ? "s" : ""}">★</button>`).join("");
export function finishView(f) {
  if (!f) return `<header class="mhead"><h1>Done</h1></header><section class="card"><p class="quiet">Nothing to finish. <a href="#/cook">Cook</a>.</p></section>`;
  const r = f.recipe;
  const lvl = row => `<div class="seg mini">${LEVELS.map(l => `<button data-flevel="${esc(row.id)}:${l}" class="${row.to === l ? "on" : ""}">${l}</button>`).join("")}</div>`;
  return `
    <header class="mhead"><h1>Done. How was it?</h1></header>
    <p class="small quiet rsum">${esc(r.title)}</p>
    <div class="stars">${STARS(f.rating)}</div>
    <textarea id="mealnote" rows="3" maxlength="1500" placeholder="How was it? What would you change? (optional)">${esc(f.note || "")}</textarea>
    <p class="small quiet">Kept in your Journal. From Stage 5, CupboardCalc will answer with the idea behind it.</p>
    <h2 class="s">What you used <em>change anything that's wrong</em></h2>
    <div class="loc">${f.rows.length ? f.rows.map(row => `<div class="used"><span>${esc(row.name)}<small class="quiet">${esc(row.amount === "count" ? `had ${row.from}` : `was ${row.from}`)}</small></span>
      ${row.amount === "count" ? `<div class="step"><button data-frow="${esc(row.id)}" data-fdelta="-1">−</button><b>${row.to}</b><button data-frow="${esc(row.id)}" data-fdelta="1">+</button></div>` : lvl(row)}</div>`).join("")
      : `<div class="used quiet small">Nothing from the kitchen to take off.</div>`}</div>
    ${f.leftovers.portions > 0 ? `<div class="card leftcard"><b>Leftovers: ${f.leftovers.portions} portion${f.leftovers.portions > 1 ? "s" : ""}</b>
      <p class="small quiet">Into the ${f.leftovers.freeze ? "freezer" : "fridge"}${f.leftovers.freeze ? "" : `, good for ${esc(r.storage?.days || 3)} days`}. ${esc(r.storage?.reheat || "")}</p>
      <div class="chips"><button class="pill${f.leftovers.freeze ? "" : " on"}" data-lfreeze="0">Fridge</button><button class="pill${f.leftovers.freeze ? " on" : ""}" data-lfreeze="1">Freezer</button><button class="pill${f.leftovers.portions ? "" : " on"}" data-lnone>None left</button></div></div>` : ""}
    <div class="row end"><button class="btn ghost" data-action="finishskip">Skip the kitchen</button><button class="btn" data-action="finishsave">Update the kitchen</button></div>`;
}

export function journalView(j, { replies = new Map(), fmtDate = d => new Date(d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) } = {}) {
  const stars = n => (n ? "★".repeat(n) + "☆".repeat(5 - n) : "");
  return `
    <header class="mhead"><h1>Journal</h1></header>
    ${j.meals.length ? j.meals.map(m => `<section class="card meal">
      <div class="spread"><div><div class="cu">${esc(m.cuisine || "")} · ${esc(fmtDate(m.at))}</div><h3>${esc(m.title)}</h3></div><span class="mstars">${stars(m.rating)}</span></div>
      ${m.lesson ? `<span class="lesson">Lesson · ${esc(m.lesson)}</span>` : ""}
      ${m.note ? `<p class="small">"${esc(m.note)}"</p>` : ""}
      ${replies.get(m.id) ? `<div class="why"><b>The idea:</b> ${esc(replies.get(m.id).reply)}${replies.get(m.id).map_id ? ` <a class="maplink" href="#/map/${esc(replies.get(m.id).map_id)}">on the map ›</a>` : ""}</div>` : ""}
      <p class="small quiet">${m.logged ? "Cooked without CupboardCalc" : `${m.minutes ? `${m.minutes} min · ` : ""}${m.people} ${m.people === 1 ? "person" : "people"}${m.leftovers ? ` · ${m.leftovers} leftover portion${m.leftovers > 1 ? "s" : ""}` : ""}`}</p>
      <div class="row">${m.recipe ? `<button class="btn ghost small-btn" data-again="${esc(m.recipeId)}">Cook again</button>` : ""}<a class="btn ghost small-btn" href="#/chat/${esc(m.id)}">Talk about it</a></div>
    </section>`).join("") : `<section class="card"><p class="quiet">Nothing cooked yet. Meals you finish in CupboardCalc appear here, with your rating and what you'd change.</p></section>`}
    ${j.notYet.length ? `<h2 class="s">Recipes you haven't cooked yet</h2>${j.notYet.map(e => `<section class="card meal"><div class="spread"><div><div class="cu">${esc(e.recipe.cuisine || "")}</div><h3>${esc(e.recipe.title)}</h3></div><button class="btn ghost small-btn" data-again="${esc(e.id)}">Cook it</button></div></section>`).join("")}` : ""}`;
}

// ---- choosing the recipe model (docs/16 step 3d) ----
const MODEL_NAME = Object.fromEntries(MODELS.map(([id, label]) => [id, label]));
function miniRecipe(r) {
  return `<div class="small quiet">${esc(r.cuisine)} · ${r.total_minutes} min · ${r.people} × ${r.nights} night${r.nights > 1 ? "s" : ""}</div>
    <h3>${esc(r.title)}</h3><span class="lesson">Lesson · ${esc(r.lesson?.name || "")}</span>
    <div class="field">INGREDIENTS</div><ul class="mini">${r.ingredients.map(i => `<li>${esc(i.name)} <span class="quiet">${esc(i.amount)}</span>${i.to_buy ? ` <small class="buy">to buy</small>` : ""}</li>`).join("")}</ul>
    <div class="field">STEPS</div><ol class="mini">${r.steps.map(st => `<li>${esc(st.text)} <span class="quiet">(${st.minutes} min)</span>${st.why ? `<div class="why"><b>Why?</b> ${esc(st.why)}</div>` : ""}${st.taste ? `<div class="taste"><b>Taste:</b> ${esc(st.taste.do)} <span class="quiet">${esc(st.taste.notice)}</span></div>` : ""}</li>`).join("")}</ol>
    ${r.storage ? `<p class="small quiet">Keeps ${esc(r.storage.days)} days: ${esc(r.storage.reheat)}</p>` : ""}`;
}
export function compareView(c, { est, left, hasKey, stockCount, confirming }) {
  const head = `<header class="mhead"><h1>Compare recipe models</h1></header>`;
  if (!c || c.phase === "intro") return `${head}
    <section class="card">
      <p>Five requests on your real kitchen, each a different cuisine and wish. For each, one idea; then <b>Haiku, Sonnet and Opus each write the full recipe</b> for it. You see them as A, B and C in a shuffled order, mark each <i>good enough</i> or not, and pick the best. Then CupboardCalc shows which was which and suggests the cheapest one that was good enough at least 4 times in 5.</p>
      <p><b>Cost: typically ${esc(fmtGbp(est.typical.gbp))}, at most ${esc(fmtGbp(est.most.gbp))}</b>, from this month's ${esc(fmtGbp(left))} left. Opus is most of it.</p>
      ${!hasKey ? `<div class="banner">Add your API key in Settings › AI first.</div>` : stockCount < 5 ? `<div class="banner">Put your real kitchen in first (at least 5 items, ideally a receipt's worth), so the recipes are cooked from your own food.</div>` : ""}
      ${confirming ? `<div class="banner"><b>This spends up to ${esc(fmtGbp(est.most.gbp))}</b> (typically ${esc(fmtGbp(est.typical.gbp))}). Run it?</div>
        <div class="row"><button class="btn" data-action="cmprun">Yes, run it</button><button class="btn ghost" data-action="cmpcancel">Not now</button></div>`
      : `<button class="btn" data-action="cmpask"${!hasKey || stockCount < 5 ? " disabled" : ""}>Run the comparison…</button>`}
    </section>`;
  if (c.phase === "running" || c.phase === "paused") {
    const done = c.rounds.reduce((n, r) => n + Object.keys(r.recipes || {}).length, 0);
    return `${head}<section class="card">
      ${c.phase === "running" ? `<div class="spinner"></div><p class="center">Writing recipe ${Math.min(15, done + 1)} of 15…</p><p class="small quiet center">A few minutes in all. Keep CupboardCalc open.</p>`
        : `<p>Stopped at ${done} of 15${c.error ? `: ${esc(c.error)}` : ""}. Nothing already written is lost.</p><div class="row"><button class="btn" data-action="cmpcontinue">Carry on</button><button class="btn ghost" data-action="cmpjudge"${done ? "" : " disabled"}>Judge what's there</button></div>`}
      <ol>${c.rounds.map(r => `<li>${esc(r.label)} · ${esc(r.cuisine)}${r.idea ? `: <i>${esc(r.idea.title)}</i>` : ""} <span class="quiet">${Object.keys(r.recipes || {}).length}/3</span></li>`).join("")}</ol>
      <p class="small quiet">Spent so far: ${esc(fmtGbp(c.spentGbp || 0))}</p></section>`;
  }
  if (c.phase === "judging") {
    const r = c.rounds[c.idx], order = r.order;
    const tabs = c.rounds.map((x, i) => `<button class="pill${i === c.idx ? " on" : ""}" data-cmpgo="${i}">${i + 1}${x.judged?.best ? " ✓" : ""}</button>`).join("");
    const card = (m, i) => { const got = r.recipes?.[m]; const L = "ABC"[i];
      if (!got) return `<div class="card cmpcard"><h3>${L}</h3><p class="quiet">Not written yet.</p></div>`;
      const good = r.judged?.good?.[m];
      return `<div class="card cmpcard${r.judged?.best === m ? " best" : ""}"><div class="spread"><b class="cmpletter">${L}</b>${got.error ? "" : `<button class="pill${r.judged?.best === m ? " on" : ""}" data-cmpbest="${m}">Best</button>`}</div>
        ${got.error ? `<p class="miss">Didn't pass CupboardCalc's checks twice: ${esc(got.error)}</p><p class="small quiet">Counts as not good enough.</p>` : `${miniRecipe(got.recipe)}
        <div class="chips"><button class="pill${good === true ? " on" : ""}" data-cmpgood="${m}:1">Good enough</button><button class="pill${good === false ? " on" : ""}" data-cmpgood="${m}:0">Not good enough</button></div>`}</div>`; };
    return `${head}<div class="chips">${tabs}</div>
      <h2 class="s">${esc(r.label)} · ${esc(r.cuisine)} <em>${r.idea ? esc(r.idea.title) : ""}</em></h2>
      <div class="cmpgrid">${order.map(card).join("")}</div>
      <div class="row end">${c.idx > 0 ? `<button class="btn ghost" data-cmpgo="${c.idx - 1}">‹ Previous</button>` : ""}${c.idx < c.rounds.length - 1 ? `<button class="btn" data-cmpgo="${c.idx + 1}">Next ›</button>` : ""}
        ${Cmp.allJudged(c.rounds) ? `<button class="btn" data-action="cmpreveal">Reveal</button>` : `<span class="small quiet">Mark every recipe and pick a best in each to reveal.</span>`}</div>`;
  }
  const sum = Cmp.summary(c.rounds);
  return `${head}<section class="card">
    <table class="rt"><tr><th>Model</th><th>Best</th><th>Good enough</th><th>Failed checks</th><th>Cost</th></tr>
    ${sum.list.map(x => `<tr${x.model === sum.pick ? ' class="ask"' : ""}><td><b>${esc(MODEL_NAME[x.model])}</b></td><td>${x.best}</td><td>${x.good} of ${x.n}</td><td>${x.failed}</td><td>${esc(fmtGbp(x.gbp))}</td></tr>`).join("")}</table>
    <p><b>Suggestion: ${esc(MODEL_NAME[sum.pick])}</b>, the cheapest that was good enough at least 4 times in 5${sum.list.find(x => x.model === sum.pick).good / Math.max(1, sum.list.find(x => x.model === sum.pick).n) < Cmp.GOOD_ENOUGH_SHARE ? " (none reached 4 in 5, so the one good enough most often)" : ""}.</p>
    <div class="row"><button class="btn" data-cmpuse="${sum.pick}">Use ${esc(MODEL_NAME[sum.pick])} for recipes</button>${sum.list.filter(x => x.model !== sum.pick).map(x => `<button class="btn ghost" data-cmpuse="${x.model}">Use ${esc(MODEL_NAME[x.model])}</button>`).join("")}</div>
    <p class="small quiet">Total spent: ${esc(fmtGbp(c.spentGbp || 0))}.</p></section>
    <h2 class="s">Cook one of them</h2>
    ${c.rounds.map((r, ri) => `<section class="card"><b>${esc(r.label)}</b>: ${r.order.map((m, i) => r.recipes?.[m]?.recipe ? `<button class="linkbtn" data-cmpcook="${ri}:${m}">${"ABC"[i]} (${esc(MODEL_NAME[m])})</button>` : "").join(" ")}</section>`).join("")}
    <button class="btn ghost" data-action="cmpreset">Start a new comparison</button>`;
}

// ---- the fridge check and "I cooked…" (docs/17) ----
export function fridgeCheckSheet(rows) {
  return `<h2 class="sheet-title">Still good?</h2><p class="small quiet">Past their usual life. One tap each.</p>
    <div class="loc">${rows.length ? rows.map(r => `<div class="used"><span>${esc(r.name)}${r.addedAt ? `<small class="quiet">in since ${esc(ago(r.addedAt))}</small>` : ""}</span>
      <span class="chips tight"><button class="pill" data-fc="${esc(r.id)}:still">Still good</button><button class="pill" data-fc="${esc(r.id)}:now">Going off</button><button class="pill" data-fc="${esc(r.id)}:gone">Gone</button></span></div>`).join("")
      : `<div class="used quiet small">All checked. Thanks.</div>`}</div>
    <div class="row end"><button class="btn" data-close>Done</button></div>`;
}

const rowCtl = (r, attr) => r.amount === "count"
  ? `<div class="step"><button data-${attr}="${esc(r.id)}:-1">−</button><b>${r.to}</b><button data-${attr}="${esc(r.id)}:1">+</button></div>`
  : `<div class="seg mini">${LEVELS.map(l => `<button data-${attr}lvl="${esc(r.id)}:${l}" class="${r.to === l ? "on" : ""}">${l}</button>`).join("")}</div>`;
export function cookedSheet(c, { aiReady }) {
  if (c.phase === "ask") return `<h2 class="sheet-title">I cooked…</h2>
    <form id="cookedform"><textarea id="cookedtext" rows="2" maxlength="300" placeholder="e.g. pasta with the mushrooms, 2 eggs and a load of the feta">${esc(c.text || "")}</textarea>
    <p class="small quiet">One line, typed or dictated. CupboardCalc works out what you used; you check it.</p>
    <div class="row end"><button type="button" class="btn ghost" data-action="cookedhand">Tick it myself</button><button class="btn"${aiReady ? "" : " disabled"}>Work it out</button></div>
    ${aiReady ? "" : `<p class="small quiet">AI is off (no key, or the month's cap reached): tick it yourself instead.</p>`}</form>`;
  if (c.phase === "thinking") return `<h2 class="sheet-title">I cooked…</h2><div class="spinner"></div><p class="quiet center">Working out what you used…</p>`;
  const rows = c.rows;
  return `<h2 class="sheet-title">${c.used ? "Used…" : "I cooked…"}</h2>
    ${c.used ? `<p class="small quiet">${esc(c.applied ? `Done: ${c.applied}. ` : "")}Not sure about these. Fix or leave out:</p>` : c.hand ? `<label class="field">WHAT WAS IT?<input id="cookedtitle" value="${esc(c.title || "")}" maxlength="80" placeholder="e.g. Mushroom pasta"></label>` : `<p class="small"><b>${esc(c.title)}</b>${c.cuisine ? ` · logged as ${esc(c.cuisine)}, so the rotation knows` : ""}</p>`}
    <h2 class="s">${c.hand ? "Change what you used" : "CupboardCalc thinks you used"} <em>${c.hand ? "" : "tick or fix"}</em></h2>
    <div class="loc">${rows.length ? rows.map(r => `<div class="used${r.keep ? "" : " off"}"><span>${esc(r.name)}<small class="quiet">${r.amount === "count" ? `had ${r.from}` : `was ${r.from}`}</small></span>
      <span class="row tight">${rowCtl(r, "cr")}${c.hand ? "" : `<button class="okbox${r.keep ? (r.sure ? "" : " ask") : " no"}" data-crkeep="${esc(r.id)}">${r.keep ? (r.sure ? "✓" : "?") : "✗"}</button>`}</span></div>`).join("")
      : `<div class="used quiet small">${c.hand ? "Nothing in this kitchen to change." : "Nothing to change in the kitchen."}</div>`}</div>
    ${c.hand ? "" : `<p class="small quiet">"?" means CupboardCalc guessed the amount: fix it if it's wrong. Tap a mark to leave that change out.${c.gbp != null ? ` Worked out for ${esc(fmtGbp(c.gbp))}.` : ""}</p>`}
    <div class="row end"><button class="btn ghost" data-close>Cancel</button><button class="btn" data-action="cookedsave">Confirm</button></div>`;
}

// ---- the Map tab (mockups 9, M5; docs/18 §5) ----
const dots = n => `<span class="dots">${[1, 2, 3].map(i => `<i class="${i <= n ? "f" : ""}"></i>`).join("")}</span>`;
const levelOf = x => x?.level || 0;
export function mapView(map, seen, teach, lv = new Map(), { due = 0, total = 0 } = {}) {
  if (!map) return `<header class="mhead"><h1>Map</h1></header><section class="card"><p class="quiet">Loading the map…</p></section>`;
  const met = map.list.filter(e => seen.get(e.id)?.cooked).length;
  const named = map.list.filter(e => (lv.get(e.id)?.level || 0) >= 2).length;
  return `<header class="mhead"><h1>Map</h1></header>
    <p class="small quiet rsum">${met} of ${map.list.length} ideas met so far${named ? `, ${named} named or yours` : ""}. Every recipe teaches one; they build on each other.</p>
    ${total ? `<section class="card spread"><span>${due ? `<b>${due} card${due === 1 ? "" : "s"}</b> ready to review` : "No cards due. Nice."}<small class="quiet block">Only ideas you've cooked. Optional, never during cooking.</small></span>
      <a class="btn${due ? "" : " ghost"}" href="#/review">${due ? "Review" : "Review anyway"}</a></section>` : ""}
    ${teach.ready.length ? `<section class="card"><h2 class="cardh">Ready to learn</h2><div class="chips">${teach.ready.slice(0, 8).map(e => `<a class="chip" href="#/map/${esc(e.id)}">${esc(e.name)}</a>`).join("")}</div>
      <p class="small quiet">Make me a meal picks its lesson from these.</p></section>` : ""}
    <div class="mapgrid">${KIND_NAMES.map(([k, label]) => `<section><h2 class="s">${label} <em>${map.list.filter(e => e.kind === k).length}</em></h2>
      <div class="loc">${map.list.filter(e => e.kind === k).map(e => `<a class="item mapitem" href="#/map/${esc(e.id)}"><div class="it-main"><span class="nm">${esc(e.name)}${lv.get(e.id)?.level ? `<small>${LEVEL_NAMES[lv.get(e.id).level]}</small>` : ""}</span>${dots(levelOf(lv.get(e.id)))}</div></a>`).join("")}</div></section>`).join("")}</div>`;
}
export function mapEntryView(e, { map, seen, fillings, taught = [], moves = [], friendLabel = "Your friend's", lv = new Map() }) {
  if (!e) return `<header class="mhead"><h1>Map</h1></header><section class="card"><p class="quiet">That idea isn't on the map. <a href="#/map">Back to the map</a></p></section>`;
  const x = seen.get(e.id);
  const needs = e.needs.map(id => map.byId.get(id)).filter(Boolean);
  const leads = map.list.filter(o => o.needs.includes(e.id));
  return `<header class="mhead"><h1 class="rtitle">${esc(e.name)}</h1></header>
    <p class="small quiet rsum"><a href="#/map">Map</a> › ${esc(KIND_NAMES.find(k => k[0] === e.kind)?.[1] || e.kind)}${e.cuisines?.length ? ` · ${esc(e.cuisines.join(", "))}` : ""}</p>
    <section class="card"><div class="lvlrow">${dots(levelOf(lv.get(e.id)))} <b>${LEVEL_NAMES[levelOf(lv.get(e.id))]}</b>${x?.cooked ? ` · cooked ${x.cooked} time${x.cooked > 1 ? "s" : ""}` : ""}</div>
      <p class="small quiet">${esc(nextStep(lv.get(e.id)))}${lv.get(e.id)?.dropped ? ` (Dropped a level: ${esc(lv.get(e.id).dropped)}.)` : ""}</p><p>${esc(e.summary)}</p>
      ${e.taste ? `<div class="taste"><b>Try this:</b> ${esc(e.taste)}</div>` : ""}</section>
    ${e.slots ? `<h2 class="s">The slots <em>what has filled them</em></h2><div class="slots3">${e.slots.map(sl => `<div class="slot3"><div class="k">${esc(sl)}</div>
      ${(fillings[sl] || []).length ? `<ul>${fillings[sl].slice(-4).map(f => `<li>${esc(f.with)}</li>`).join("")}</ul>` : `<p class="small quiet">Nothing yet.</p>`}</div>`).join("")}</div>
      <p class="small quiet">Swap what fills one slot and it's a new dish.</p>` : ""}
    ${needs.length || leads.length ? `<section class="card">${needs.length ? `<p class="small"><b>Builds on:</b> ${needs.map(n => `<a href="#/map/${esc(n.id)}">${esc(n.name)}</a>`).join(" · ")}</p>` : ""}
      ${leads.length ? `<p class="small"><b>Leads to:</b> ${leads.map(n => `<a href="#/map/${esc(n.id)}">${esc(n.name)}</a>`).join(" · ")}</p>` : ""}</section>` : ""}
    ${x?.meals?.length ? `<h2 class="s">Your meals with it</h2><section class="card">${x.meals.slice(-6).reverse().map(m => `<div class="ing"><span>${esc(m.title)}${m.lesson ? ` <small class="lesson tiny">the lesson</small>` : ""}</span><span class="quiet">${esc(new Date(m.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" }))}</span></div>`).join("")}</section>` : ""}
    ${moves.length ? `<h2 class="s">${esc(friendLabel)} way</h2><section class="card">${moves.map(m => `<p class="small"><span class="friend">${esc(m.kind)}</span> ${esc(m.text)}</p>`).join("")}</section>` : ""}
    <a class="btn ghost planbtn" href="#/plan/${esc(e.id)}">Plan my own ${esc(e.kind === "template" ? e.name.split(" &")[0].toLowerCase() : "meal with this")}</a>
    ${taught.length ? `<h2 class="s">What your meals taught</h2><section class="card">${taught.map(t => `<p class="small"><b>${esc(t.title)}:</b> "${esc(t.note)}" → ${esc(t.reply)}</p>`).join("")}</section>` : ""}
    <h2 class="s">Cards</h2><section class="card">${e.cards.map(c => `<details class="qa"><summary>${esc(c.q)}</summary><p>${esc(c.a)}</p></details>`).join("")}
      <p class="small quiet">Tap a question for its answer. Spaced review arrives in step 6b.</p></section>`;
}

// ---- the notebook (docs/18 §7) ----
export function noteSheet(n, { label }) {
  if (n.phase === "paste") return `<h2 class="sheet-title">Add to the notebook</h2>
    <form id="noteform"><textarea id="notetext" rows="8" maxlength="6000" placeholder="Paste a recipe or tip she sent (from your Notes app)">${esc(n.text || "")}</textarea>
    <p class="small quiet">A recipe is kept whole, ready to cook. Her moves (dish shapes she riffs on, swaps, rules of thumb) are pulled out too, for you to check. About 0.1p.</p>
    <div class="row end"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Read it</button></div></form>`;
  if (n.phase === "reading") return `<h2 class="sheet-title">Add to the notebook</h2><div class="spinner"></div><p class="quiet center">Reading it…</p>`;
  return `<h2 class="sheet-title">${esc(n.title)}</h2>
    ${n.recipe ? `<section class="card"><p><b>Recipe kept whole:</b> ${esc(n.recipe.name)}</p><p class="small quiet">${n.recipe.ingredients.length} ingredients · ${n.recipe.steps.length} steps in her words. You can cook it from the notebook.</p></section>` : ""}
    <p class="small quiet">${n.moves.length ? `Moves to carry to other meals: keep the ones that are really ${label === "Your friend's" ? "hers" : esc(label)}. Tap to leave one out.` : n.recipe ? "" : "Nothing reusable found in that. You can still keep it for reference."}</p>
    <div class="loc">${n.moves.map((m, i) => `<div class="used${m.keep ? "" : " off"}"><span>${esc(m.text)}<small class="quiet">${esc(m.kind)}${m.applies_to ? ` · ${esc(m.applies_to)}` : ""}${m.map_id ? " · on the map" : ""}</small></span>
      <button class="okbox${m.keep ? "" : " no"}" data-notekeep="${i}">${m.keep ? "✓" : "✗"}</button></div>`).join("")}</div>
    <div class="row end"><button class="btn ghost" data-close>Cancel</button><button class="btn" data-action="notesave">${n.recipe ? "Save" : `Keep ${n.moves.filter(m => m.keep).length}`}</button></div>`;
}

// ---- Review (docs/18 §4) ----
export function reviewView(rv) {
  const head = `<header class="mhead"><h1>Review</h1><a class="linkbtn" href="#/map">Map ›</a></header>`;
  if (!rv || !rv.queue.length) return `${head}<section class="card"><p>No cards to review yet. Cards appear for ideas you've cooked.</p></section>`;
  if (rv.idx >= rv.queue.length) {
    const right = rv.results.filter(Boolean).length;
    return `${head}<section class="card center"><p class="big">${right} of ${rv.results.length} right</p><p class="small quiet">Right answers come back later each time; misses come back soon.</p>
      <div class="row" style="justify-content:center"><a class="btn" href="#/map">Done</a></div></section>`;
  }
  const c = rv.queue[rv.idx];
  return `${head}<p class="small quiet rsum">Card ${rv.idx + 1} of ${rv.queue.length} · ${esc(c.idea)}</p>
    <section class="card qcard reviewcard"><p class="q">${esc(c.q)}</p>
      ${rv.shown ? `<p class="a">${esc(c.a)}</p><div class="row"><button class="btn ghost" data-review="0">Missed it</button><button class="btn" data-review="1">Got it</button></div>`
        : `<button class="btn" data-action="reveal">Show answer</button>`}
      <p class="small quiet"><a href="#/map/${esc(c.map_id)}">About ${esc(c.idea)} ›</a></p></section>`;
}

// ---- plan it yourself (docs/18 §6) ----
export function planView(p, { focus, aiReady, writing }) {
  const head = `<header class="mhead"><h1>Plan it yourself</h1></header>`;
  const prompt = focus?.slots ? `Think in its slots: ${focus.slots.join(" · ")}.` : "What's the main thing, how will you cook it, what goes with it, how will you finish it?";
  const c = p?.coach;
  return `${head}
    ${focus ? `<p class="small quiet rsum">Working on <a href="#/map/${esc(focus.id)}">${esc(focus.name)}</a>. ${esc(prompt)}</p>` : `<p class="small quiet rsum">${esc(prompt)}</p>`}
    <form id="planform"><textarea id="plantext" rows="5" maxlength="1500" placeholder="e.g. squash and sage lasagna: roast the squash first, ricotta and lemon as the creamy layer, breadcrumbs on top">${esc(p?.text || "")}</textarea>
      <div class="row end"><button class="btn"${aiReady && !p?.busy ? "" : " disabled"}>${c ? "Coach me again" : "Coach me"}</button></div></form>
    ${!aiReady ? `<p class="small quiet">Coaching needs the AI (an API key, and this month's cap not reached).</p>` : ""}
    ${p?.busy ? `<div class="card center"><div class="spinner"></div><p class="quiet">Reading your plan…</p></div>` : ""}
    ${c ? `<section class="card coach">
      <h2 class="sheet-title">${esc(c.title)}</h2>
      ${c.sound ? `<div class="banner okbanner">A sound plan.${c.sound_for.length ? ` It counts towards making <b>${esc(c.soundNames.join(", "))}</b> yours.` : ""}</div>` : `<div class="banner">Not quite there yet. Have a look at what's missing.</div>`}
      ${c.good.length ? `<div class="field">GOOD</div><ul>${c.good.map(g => `<li>${esc(g)}</li>`).join("")}</ul>` : ""}
      ${c.missing.length ? `<div class="field">WORTH ADDING</div><ul>${c.missing.map(g => `<li>${esc(g)}</li>`).join("")}</ul>` : ""}
      ${c.question ? `<div class="field">THINK ABOUT</div><p>${esc(c.question)}</p>` : ""}
      ${c.uses.length ? `<div class="field">IDEAS IT USES</div><div class="chips">${c.useNames.map(([id, n]) => `<a class="chip" href="#/map/${esc(id)}">${esc(n)}</a>`).join("")}</div>` : ""}
      <p class="small quiet">Coached for ${esc(fmtGbp(p.gbp || 0))}.</p>
      <div class="row end"><button class="btn"${writing || !aiReady ? " disabled" : ""} data-action="planwrite">${writing ? "Writing it up…" : "Write it up as a recipe"}</button></div>
    </section>` : ""}`;
}

// ---- checks at the moments that matter (D80) ----
export function cookCheckSheet(c) {
  return `<h2 class="sheet-title">Still got these?</h2><p class="small quiet">So the recipe only uses what's really there. Tap anything that's gone.</p>
    <div class="loc">${c.items.map(it => `<div class="used${it.gone ? " off" : ""}"><span>${esc(it.name)}${it.estimated ? `<small class="quiet">estimated: ${esc(it.estimated)}</small>` : ""}</span>
      <button class="okbox${it.gone ? " no" : ""}" data-cc="${esc(it.id)}">${it.gone ? "✗" : "✓"}</button></div>`).join("")}</div>
    <div class="row end"><button class="btn ghost" data-close>Cancel</button><button class="btn" data-action="cookchecked">${c.items.some(i => i.gone) ? "Write it without those" : "All good, write it"}</button></div>`;
}
export function shopCheckSheet(rows) {
  const LV = [["full", "Plenty"], ["some", "Some"], ["low", "Low"], ["out", "Out"]];
  return `<h2 class="sheet-title">Before you shop</h2><p class="small quiet">The everyday things and anything low. One tap each, or leave the ones you're not sure of.</p>
    <div class="loc">${rows.length ? rows.map(r => `<div class="used"><span>${esc(r.name)}<small class="quiet">${r.estimated ? `probably ${esc(r.level)}` : esc(r.level)}</small></span>
      <span class="chips tight">${(r.amount === "count" ? [["full", "Got some"], ["out", "Out"]] : LV).map(([l, t]) => `<button class="pill${r.done === l ? " on" : ""}" data-sc="${esc(r.id)}:${l}">${t}</button>`).join("")}</span></div>`).join("")
      : `<div class="used quiet small">Nothing to check.</div>`}</div>
    <div class="row end"><button class="btn" data-close>Done</button></div>`;
}

// ---- talking about a meal (D86) ----
const bubbles = msgs => msgs.map(m => `<div class="bubble ${m.role}">${esc(m.text)}${m.map_id ? ` <a class="maplink" href="#/map/${esc(m.map_id)}">on the map ›</a>` : ""}</div>`).join("");
export function chatView(msgs, { title, busy, aiReady }) {
  return `<header class="mhead"><h1 class="rtitle">${esc(title)}</h1><a class="linkbtn" href="#/journal">Journal ›</a></header>
    <div class="chat">${bubbles(msgs) || `<p class="small quiet">Ask anything about this meal: what went wrong, what to change, what goes with it.</p>`}
      ${busy ? `<div class="bubble ai quiet">Thinking…</div>` : ""}</div>
    <form id="chatform" class="chatform"><textarea id="chattext" rows="2" maxlength="1500" placeholder="e.g. the tofu stuck when I turned it: what did I do wrong?"></textarea>
      <button class="btn"${aiReady && !busy ? "" : " disabled"}>Send</button></form>
    ${aiReady ? "" : `<p class="small quiet">Talking needs the AI (an API key, and this month's cap not reached).</p>`}`;
}
export function askSheet(msgs, { busy, aiReady }) {
  return `<h2 class="sheet-title">Ask</h2>
    <div class="chat">${bubbles(msgs) || `<p class="small quiet">Stuck? "It's sticking, what now?", "No lemon, what instead?"</p>`}${busy ? `<div class="bubble ai quiet">Thinking…</div>` : ""}</div>
    <form id="askform" class="chatform"><textarea id="asktext" rows="2" maxlength="600" placeholder="Ask about this step"></textarea><button class="btn"${aiReady && !busy ? "" : " disabled"}>Send</button></form>
    <div class="row end"><button class="btn ghost" data-close>Back to cooking</button></div>`;
}

// ---- the notebook pages (D88, D89) ----
export function notebookView(nb, { aiReady }) {
  const item = src => `<li><a href="#/her/${esc(src.id)}"><span>${esc(src.recipe?.name || src.title)}<small>${src.recipe ? `${src.recipe.ingredients.length} ingredients · ` : ""}${src.moves.length} move${src.moves.length === 1 ? "" : "s"} · ${esc(ago(src.at))}</small></span><span class="quiet">›</span></a></li>`;
  const notes = nb.sources.filter(s => !s.recipe);
  return `<header class="mhead"><h1>${esc(nb.label)} notebook</h1><a class="linkbtn" href="#/settings">Settings ›</a></header>
    <button class="btn" data-action="noteadd"${aiReady ? "" : " disabled"}>Add something she sent</button>
    ${aiReady ? "" : `<p class="small quiet">Adding needs the AI (an API key, and this month's cap not reached).</p>`}
    <h2 class="s">Recipes <em>${nb.recipes.length}</em></h2>
    ${nb.recipes.length ? `<ul class="hist notebooklist">${nb.recipes.map(item).join("")}</ul>` : `<p class="small quiet">None yet. Paste a recipe she sent and it's kept whole, ready to cook.</p>`}
    ${notes.length ? `<h2 class="s">Tips and notes <em>${notes.length}</em></h2><ul class="hist notebooklist">${notes.map(item).join("")}</ul>` : ""}`;
}
export function herView(src, { label, aiReady, busy }) {
  if (!src) return `<header class="mhead"><h1>Not found</h1><a class="linkbtn" href="#/notebook">Notebook ›</a></header><p class="quiet">That entry has been removed.</p>`;
  const r = src.recipe;
  return `<header class="mhead"><h1 class="rtitle">${esc(r?.name || src.title)}</h1><a class="linkbtn" href="#/notebook">Notebook ›</a></header>
    <p class="small quiet rsum">${esc(label)} ${r ? "recipe" : "note"}${r?.serves ? ` · serves ${esc(r.serves)}` : ""} · added ${esc(ago(src.at))}</p>
    ${r ? `${r.warnings.length ? `<div class="banner">Not vegetarian as written (${esc(r.warnings.join(", "))}): CupboardCalc will swap ${r.warnings.length === 1 ? "it" : "them"} when it writes it up.</div>` : ""}
      <h2 class="s">Ingredients</h2><section class="card">${r.ingredients.map(i => `<div class="ing"><span>${esc(i)}</span></div>`).join("")}</section>
      <h2 class="s">Her method</h2><section class="card"><ol class="mini">${r.steps.map(x => `<li>${esc(x)}</li>`).join("")}</ol></section>
      <button class="btn" data-action="cookher"${aiReady && !busy ? "" : " disabled"}>${busy ? "Writing it up…" : "Cook it"}</button>
      <p class="small quiet">Written up her way, with timings, timers and a taste checkpoint, using what's in your kitchen (anything missing is swapped or goes on the shopping list). About 0.4p.</p>`
    : `<section class="card"><p class="small pre">${esc(src.text || "")}</p></section>
      ${src.text ? `<button class="btn ghost" data-action="readher"${aiReady && !busy ? "" : " disabled"}>${busy ? "Reading…" : "This is a recipe: keep it as one"}</button>` : ""}`}
    ${src.moves.length ? `<h2 class="s">Moves taken from it</h2><section class="card">${src.moves.map(m => `<p class="small"><span class="friend">${esc(m.kind)}</span> ${esc(m.text)}</p>`).join("")}</section>` : ""}
    ${r && src.text ? `<details class="qa"><summary>What she sent</summary><p class="small pre">${esc(src.text)}</p></details>` : ""}
    <button class="btn ghost danger" data-action="removeher">Remove from the notebook</button>
    <p class="small quiet">Removes it and its moves. You can undo it straight after, or from Settings › Recent changes.</p>`;
}
