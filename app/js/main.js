// CupboardCalc app controller (Stage 1c): owns the device database, the event log and the worked-out kitchen,
// renders the views and turns taps into events. Every change is an event (docs/08) and syncs (D22).
import { openDb, makeStore } from "./db.js";
import { makeEvent, toArchive, readArchive } from "./events.js";
import { createSyncer } from "./syncer.js";
import * as K from "./kitchen.js";
import { parseQuick, guessLocation, TIDY_SYSTEM, TIDY_SCHEMA, tidyText, checkTidy } from "./quickadd.js";
import { suggest } from "./foods.js";
import { $, esc, ago, SPROUT, ICONS, createSheet, createToast } from "./ui.js";
import * as V from "./views.js";
import * as R from "./receipt.js";
import { callJson, AiUnavailable } from "./ai.js";
import { budget, estimateUsd, toGbp } from "./prices.js";
import * as C from "./cook.js";
import { checkIdeas, checkRecipe, retryText, notVegetarian } from "./checks.js";
import * as Run from "./run.js";
import * as F from "./finish.js";
import * as Cmp from "./compare.js";
import * as U from "./upkeep.js";
import * as L from "./learn.js";
import * as N from "./notebook.js";
import * as Ch from "./chat.js";

const TABS = [["kitchen", "Kitchen"], ["cook", "Cook"], ["map", "Map"], ["journal", "Journal"], ["settings", "Settings"]];
const LATER = {};
const guessDevice = () => (/iPhone/.test(navigator.userAgent) ? "iPhone" : /iPad/.test(navigator.userAgent) ? "iPad" : /Mac/.test(navigator.userAgent) ? "Mac" : "This device");
const isMac = () => matchMedia("(min-width: 900px)").matches;

async function main() {
  const store = makeStore(await openDb());
  let device = await store.getMeta("deviceName", null);
  if (!device) { device = guessDevice(); await store.setMeta("deviceName", device); }
  let events = await store.allEvents();
  let state = K.reduce(events);
  let place = await store.getMeta("activePlace", K.DEFAULT_PLACE.id);
  if (!state.places.has(place)) place = K.DEFAULT_PLACE.id;
  let filter = "";
  let apiKey = await store.getSecret("anthropicKey");
  let pending = await store.getMeta("pendingReceipt", null);   // a receipt being reviewed survives a reload (docs/15)
  const DEFAULT_OPTS = { quick: false, light: false, protein: false, soon: true, cheap: "normal", people: 1, nights: "auto", text: "" };
  let cookOpts = { ...DEFAULT_OPTS, ...(await store.getMeta("cookOpts", {})) };   // per device
  let session = await store.getMeta("cookSession", null);                        // ideas / recipe being worked on (per device)
  if (session?.phase === "ideas" || session?.phase === "recipe") session = { ...session, phase: null };
  let run = await store.getMeta("cookRun", null);          // the meal being cooked on this device (timers are clock times)
  let finishing = await store.getMeta("finishing", null);   // the finish screen's answers, kept until saved
  let cmp = await store.getMeta("compare", null);        // the model comparison (per device; kept so paid work is never lost)
  if (cmp?.phase === "running") cmp.phase = "paused";
  let cmpConfirm = false;
  let cooked = null;                                      // the "I cooked…" sheet
  let inspire = await store.getMeta("inspire", null), inspiring = false;
  let map = null;                                          // the cooking map (app/map/*.json, docs/18)
  try { map = L.indexMap((await Promise.all(L.MAP_FILES.map(f => fetch(`map/${f}.json`).then(r => r.json())))).flat()); } catch (e) { console.warn("map", e); }
  let snapCount = (await store.snapshots()).length;   // kept up to date in reload() so drawing a screen never waits (a late draw once overwrote a newer tab)
  if (pending?.reading) pending = null;
  let sheetFor = null;               // what the open sheet shows: { kind: "item", pid } | { kind: "qa" }
  const qaChoices = new Map();       // quick add: the cook's location / amount choices for new items

  const app = $("#app");
  app.innerHTML = `
    <aside class="side">
      <div class="brand">${SPROUT}CupboardCalc</div>
      <nav class="sidenav">${TABS.filter(t => t[0] !== "settings").map(([k, l]) => `<a href="#/${k}" data-tab="${k}">${ICONS[k]}${l}</a>`).join("")}</nav>
      <div class="grow"></div>
      <nav class="sidenav"><a href="#/settings" data-tab="settings">${ICONS.settings}Settings</a></nav>
      <div class="syncline" data-sync></div>
    </aside>
    <main class="main" id="view"></main>
    <nav class="tabbar">${TABS.map(([k, l]) => `<a href="#/${k}" data-tab="${k}">${ICONS[k]}${l}</a>`).join("")}</nav>
    <div id="sheet" class="sheet"></div>
    <div id="toast" class="toast" role="status"></div>`;
  const sheet = createSheet($("#sheet"));
  const toast = createToast($("#toast"));

  const busy = () => route() === "cooking" || !!plan?.busy || planWriting || cmp?.phase === "running" || sheet.isOpen || !!pending?.reading || session?.phase === "ideas" || session?.phase === "recipe" || !!(document.activeElement?.matches?.("input:not([type=file])") && document.activeElement.value);
  const syncer = createSyncer({ store, isBusy: busy, onPulled: async () => { await reload(); } });

  const route = () => (location.hash.match(/^#\/(\w+)/) || [])[1] || "kitchen";

  // ---- changing things ----
  async function reload() {
    events = await store.allEvents();
    state = K.reduce(events);
    snapCount = (await store.snapshots()).length;
    if (!state.places.has(place)) place = K.DEFAULT_PLACE.id;
    render(false);
    if (sheetFor?.kind === "item") sheet.update(itemHtml(sheetFor.pid));
  }
  /** Append events (each [type, data]) and sync; returns them. */
  async function commit(list, { undoText } = {}) {
    const made = list.map(([type, data]) => makeEvent(type, data, { device }));
    await store.addEvents(made);
    await reload();
    syncer.changed();
    if (undoText) toast.show(undoText, () => commit(made.map(e => K.undo(e.id)).reverse()));
    return made;
  }
  const pname = pid => state.products.get(pid)?.name || "Item";

  // ---- rendering ----
  function syncLine(s) {
    const cls = { ok: "ok", syncing: "busy", waiting: "wait", reconnect: "wait", error: "bad", off: "off" }[s.state] || "off";
    const text = s.state === "ok" ? `Synced${s.at ? " · " + ago(new Date(s.at).toISOString()) : ""}` : s.text;
    return `<span class="dot ${cls}"></span>${esc(text)}`;
  }
  function paintSync(s) { app.querySelectorAll("[data-sync]").forEach(el => { el.innerHTML = syncLine(s); }); }

  const aiReady = () => !!apiKey && !budget(events).capped;
  function renderKitchenList() { const el = $("#klist"); if (el) el.innerHTML = V.kitchenList(state, place, { filter, shop: U.shoppingList(state, events, place), inspire, inspiring, aiReady: aiReady() }); }

  let lastRoute = null;
  function render(full = true) {
    const r = route();
    document.documentElement.dataset.view = r;
    app.querySelectorAll("[data-tab]").forEach(a => a.classList.toggle("on", a.dataset.tab === r));
    if (r === "kitchen") {
      if (full || lastRoute !== "kitchen" || !$("#klist")) { $("#view").innerHTML = V.kitchenHeader({ places: state.places, place }); filter = ""; }
      else { const sel = $("#place"); if (sel) sel.innerHTML = [...state.places.values()].map(p => `<option value="${esc(p.id)}"${p.id === place ? " selected" : ""}>${esc(p.name)}</option>`).join(""); }
      renderKitchenList();
      const bn = $("#budgetnote"); if (bn) bn.innerHTML = V.budgetNote(budget(events));
    } else if (r === "receipt") {
      if (full || !document.activeElement?.matches("#rqname")) $("#view").innerHTML = V.receiptView(pending, { placeName: state.places.get(place)?.name || "Home", products: state.products, seen: pending?.receipt ? R.seenBefore(events, pending.receipt) : false });
    } else if (r === "cook") {
      if (full || !document.activeElement?.matches("#cooktext")) {
        const prefs = C.cookPrefs(events), b = budget(events);
        $("#view").innerHTML = V.cookView({ opts: cookOpts, next: C.rotation(prefs.cuisines, events)[0] || { cuisine: "any" }, useSoon: C.stockContext(state, place).useSoon,
          session, places: state.places, place, ai: { ready: !!apiKey && !b.capped, hasKey: !!apiKey, budget: b, run }, nb: nbook() });
      }
    } else if (r === "cooking") {
      $("#view").innerHTML = V.cookingView(run, Date.now(), { wake: !!wakeLock, friendLabel: nbook().label });
    } else if (r === "finish") {
      if (full || !document.activeElement?.matches("#mealnote")) $("#view").innerHTML = V.finishView(finishing);
    } else if (r === "map") {
      const id = decodeURIComponent(location.hash.split("/").slice(2).join("/"));
      const seen = L.exposure(events, state.undone);
      const taught = [...L.reflections(events, state.undone).values()].filter(x => x.map_id === id)
        .map(x => { const m = events.find(e => e.id === x.meal); return { title: m?.title || "A meal", note: m?.note || "", reply: x.reply }; });
      $("#view").innerHTML = id && map ? V.mapEntryView(map.byId.get(id), { map, seen, fillings: L.slotFillings(events, state.undone, id), taught, moves: nbook().moves.filter(m => m.map_id === id), friendLabel: nbook().label, lv: L.levels(events, state.undone) })
        : V.mapView(map, seen, map ? L.teachNext(map, seen) : { ready: [] }, L.levels(events, state.undone),
          map ? (cards => ({ due: L.dueCards(cards, Date.now(), 99).length, total: cards.length }))(L.cardSchedule(map, events, state.undone)) : {});
    } else if (r === "plan") {
      const id = decodeURIComponent(location.hash.split("/").slice(2).join("/")) || plan?.focus || null;
      if (id && plan?.focus !== id) plan = { focus: id, text: "" };
      if (full || !document.activeElement?.matches("#plantext")) $("#view").innerHTML = V.planView(plan, { focus: id && map ? map.byId.get(id) : null, aiReady: aiReady(), writing: planWriting });
    } else if (r === "notebook") {
      $("#view").innerHTML = V.notebookView(nbook(), { aiReady: aiReady() });
    } else if (r === "her") {
      const id = decodeURIComponent(location.hash.split("/").slice(2).join("/"));
      $("#view").innerHTML = V.herView(nbook().sources.find(s => s.id === id), { label: nbook().label, aiReady: aiReady(), busy: herBusy === id });
    } else if (r === "chat") {
      const id = decodeURIComponent(location.hash.split("/").slice(2).join("/"));
      const meal = events.find(e => e.id === id);
      if (full || !document.activeElement?.matches("#chattext")) $("#view").innerHTML = V.chatView(Ch.thread(events, state.undone, id), { title: meal?.title || "This meal", busy: chatBusy === id, aiReady: aiReady() });
    } else if (r === "review") {
      if (!review && map) { const cards = L.cardSchedule(map, events, state.undone); const due = L.dueCards(cards); review = { queue: due.length ? due : [...cards].sort((a, b) => a.due - b.due).slice(0, 5), idx: 0, shown: false, results: [] }; }
      $("#view").innerHTML = V.reviewView(review);
    } else if (r === "compare") {
      $("#view").innerHTML = V.compareView(cmp, { est: Cmp.estimate(), left: budget(events).left, hasKey: !!apiKey, stockCount: C.stockContext(state, place).count, confirming: cmpConfirm });
    } else if (r === "journal") {
      $("#view").innerHTML = V.journalView(F.journal(events, state.undone), { replies: L.reflections(events, state.undone) });
    } else if (r === "recipe") {
      $("#view").innerHTML = V.recipeView(session, { products: state.products, avail: session?.recipe ? F.availability(session.recipe, state, place) : null, friendLabel: nbook().label });
    } else if (r === "settings") {
      if (full || !document.activeElement?.matches("#view input")) $("#view").innerHTML = V.settingsView({ state, device, syncer, events, snapshots: snapCount, ai: { keyTail: apiKey ? apiKey.slice(-4) : null, budget: budget(events), ...C.cookPrefs(events) }, nb: nbook() });
    } else location.hash = "#/kitchen";
    lastRoute = r;
    paintSync(syncer.status);
  }

  // ---- the item sheet and quick add ----
  let cardBusy = null;
  let note = null;
  let review = null;
  let chatBusy = null;
  let herBusy = null;                                      // the notebook entry being read or written up                                     // the thread waiting for a reply
  let plan = await store.getMeta("plan", null);            // plan it yourself (per device)
  if (plan?.busy) plan.busy = false;
  let planWriting = false;                                       // the Review session (cards fixed when it starts)                                         // the notebook's add sheet
  const nbook = () => N.notebook(events, state.undone);
  const itemHtml = pid => V.itemSheet(state, place, pid, { card: L.ingredientCards(events, state.undone).get(pid), cardBusy: cardBusy === pid, aiReady: aiReady() });
  function openItem(pid) { toast.hide(); sheetFor = { kind: "item", pid }; sheet.open(itemHtml(pid), { closed: () => { sheetFor = null; } }); }
  async function writeCard(pid) {
    const p = state.products.get(pid); if (!p) return;
    cardBusy = pid; sheet.update(itemHtml(pid));
    try {
      const r = await callJson({ key: apiKey, events, model: C.DEFAULT_MODEL, system: L.CARD_SYSTEM, content: [{ type: "text", text: `The ingredient: ${p.name}` }], schema: L.CARD_SCHEMA,
        maxTokens: 1500, effort: "low", estUsd: estimateUsd(C.DEFAULT_MODEL, { textTokens: 400, maxOut: 1500 }), kind: "ingredient card", record: (type, data) => commit([[type, data]]) });
      const card = L.checkCard(r.data, notVegetarian);
      if (card) await commit([["ingredient.card", { product: pid, card }]]);
    } catch (e) { toast.show(e instanceof AiUnavailable ? e.message : `Couldn't write the card: ${e.message}`); }
    cardBusy = null; if (sheetFor?.pid === pid) sheet.update(itemHtml(pid));
  }
  function openQuickAdd() {
    toast.hide(); qaChoices.clear(); qaTidy = null; sheetFor = { kind: "qa" };
    sheet.open(V.quickAddSheet(state.places.get(place)?.name || "Home"), { closed: () => { sheetFor = null; } });
  }
  let qaTidy = null, qaTimer = null;                       // Haiku's tidy-up of the current line, if it's for this exact text
  const qaText = () => ($("#qa")?.value || "").trim();
  const qaItems = () => (qaTidy && qaTidy.text === qaText() ? qaTidy.items : parseQuick(qaText(), state.products));
  const paintQa = () => {
    const el = $("#qaprev"); if (el) el.innerHTML = V.quickAddPreview(qaItems(), qaChoices);
    const st = $("#qatidy"); if (st) st.textContent = qaTidy?.busy ? "Tidying…" : qaTidy && qaTidy.text === qaText() ? "Tidied ✓" : "";
    const frag = ($("#qa")?.value || "").split(",").at(-1).trim().replace(/^(?:\d+\s*(?:x\s*)?|a\s+|an\s+|some\s+|half\s+a\s+(?:bag\s+of\s+)?)/i, "");
    const sug = $("#qasug"); if (sug) sug.innerHTML = V.quickAddSuggestions(suggest(frag, [...state.products.values()]));
  };
  function scheduleTidy() {
    clearTimeout(qaTimer);
    const text = qaText();
    if (!aiReady() || text.length < 3) return;
    qaTimer = setTimeout(async () => {
      if (text !== qaText()) return;
      qaTidy = { text, busy: true, items: parseQuick(text, state.products) }; paintQa();
      try {
        const r = await callJson({ key: apiKey, events, model: C.DEFAULT_MODEL, system: TIDY_SYSTEM, content: [{ type: "text", text: tidyText(text, state.products) }], schema: TIDY_SCHEMA,
          maxTokens: 2500, effort: "low", estUsd: estimateUsd(C.DEFAULT_MODEL, { textTokens: 1500, maxOut: 2500 }), kind: "quick add", record: (type, data) => commit([[type, data]]) });
        const items = checkTidy(r.data, state.products);
        qaTidy = items.length ? { text, items } : null;
      } catch (e) { qaTidy = null; console.warn("tidy", e); }
      if (sheetFor?.kind === "qa") paintQa();
    }, 1200);
  }
  async function saveQuickAdd() {
    const items = qaItems();
    if (!items.length) return;
    const list = [];
    for (const it of items) {
      const c = qaChoices.get(it.product) || {};
      const amount = it.known ? state.products.get(it.product).amount : c.amount || it.amount;
      const level = c.level || it.level || null;
      if (!it.known) list.push(K.newProduct({ name: it.name, location: c.location || it.location || guessLocation(it.name), amount, pack: 1, unit: it.unit,
        freshDays: it.life || null, always: c.always ?? it.always, everyday: c.everyday ?? it.everyday }));
      if (amount === "count") list.push(K.addStock(place, it.product, it.n || 1));
      else if (it.known && level) list.push(K.setLevel(place, it.product, level));        // "half a bag of spinach" says how much is there now
      else { list.push(K.addStock(place, it.product)); if (level && level !== "full") list.push(K.setLevel(place, it.product, level)); }
    }
    sheet.close(); qaTidy = null;
    await commit(list, { undoText: `Added ${items.length} item${items.length > 1 ? "s" : ""}` });
  }

  // ---- receipts (docs/15) ----
  async function loadImage(file) {
    try { return await createImageBitmap(file, { imageOrientation: "from-image" }); }
    catch {
      const url = URL.createObjectURL(file);
      try { const img = new Image(); img.src = url; await img.decode(); return img; } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
    }
  }
  async function photoBlocks(file) {
    const img = await loadImage(file);
    const W = img.width || img.naturalWidth, H = img.height || img.naturalHeight;
    const t = R.tiles(W, H);
    const canvas = document.createElement("canvas"); canvas.width = t.w;
    const blocks = [], dims = [];
    for (const tile of t.tiles) {
      canvas.height = tile.h;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, t.w, tile.h);
      ctx.drawImage(img, 0, tile.y / t.scale, W, tile.h / t.scale, 0, 0, t.w, tile.h);
      blocks.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: canvas.toDataURL("image/jpeg", 0.85).split(",")[1] } });
      dims.push({ w: t.w, h: tile.h });
    }
    return { blocks, dims };
  }
  const savePending = () => store.setMeta("pendingReceipt", pending?.reading ? null : pending);
  async function scanReceipt(file) {
    if (!file || !/^image\//.test(file.type || "image/")) { toast.show("That isn't a photo."); return; }
    sheet.isOpen && sheet.close(); toast.hide();
    pending = { reading: true };
    if (route() !== "receipt") location.hash = "#/receipt"; else render();
    try {
      const { blocks, dims } = await photoBlocks(file);
      const content = [...blocks, { type: "text", text: `The receipt photo, in ${blocks.length} piece${blocks.length > 1 ? "s" : ""} from top to bottom. Read it.` }];
      const r = await callJson({ key: apiKey, events, model: R.MODEL, system: R.SYSTEM, content, schema: R.SCHEMA, maxTokens: 8000, effort: "low",
        estUsd: estimateUsd(R.MODEL, { images: dims, maxOut: 8000 }), kind: "receipt",
        record: (type, data) => commit([[type, data]]) });
      const { receipt, dropped } = R.checkReading(r.data);
      const matched = R.matchLines(receipt, R.dictionary(events, state.undone), state.products);
      pending = { receipt, matched, answers: matched.questions.map(q => ({ ...q.answer })), idx: 0, dropped, usd: r.usd, gbp: toGbp(r.usd) };
    } catch (e) {
      console.warn(e);
      pending = { error: e instanceof AiUnavailable ? e.message : `Couldn't read that receipt: ${e.message}` };
    }
    await savePending();
    render();
  }
  async function reviewChanged() { await savePending(); render(); }

  // ---- Make me a meal (docs/16) ----
  const withPantry = o => { const pr = C.cookPrefs(events); return { ...o, spices: pr.spices, portionLine: C.portionLine(pr) }; };   // herbs and spices (D77), portions (D87)
  const saveSession = () => store.setMeta("cookSession", session);
  const saveOpts = () => store.setMeta("cookOpts", cookOpts);
  /** One structured call with one retry: `check(data)` returns { ok, problems, value }; a failed check asks again once. */
  async function askChecked({ kind, system, text, schema, est, check, maxTokens, effort, model: forced }) {
    const model = forced || C.cookPrefs(events).model;
    const go = extra => callJson({ key: apiKey, events, model, system, content: [{ type: "text", text: extra ? `${text}\n\n${extra}` : text }], schema, maxTokens, effort,
      estUsd: estimateUsd(model, est), kind, record: (type, data) => commit([[type, data]]) });
    let gbp = 0;
    let r = await go(); gbp += r.gbp;
    let c = check(r.data);
    if (!c.ok) { r = await go(retryText(c.problems)); gbp += r.gbp; c = check(r.data); }
    if (!c.ok) throw new Error(`CupboardCalc checked the reply and couldn't use it: ${c.problems.slice(0, 3).join(" ")}`);
    return { value: c.value, gbp, notes: c.notes || [] };
  }
  function cuisinesFor() {
    const prefs = C.cookPrefs(events);
    const named = C.namedCuisine(cookOpts.text, [...new Set([...C.CUISINES, ...prefs.cuisines])]);
    if (named) return [named];
    const rot = C.rotation(prefs.cuisines, events).map(x => x.cuisine);
    while (rot.length < 3) rot.push(rot[rot.length % Math.max(1, rot.length)] || "any");
    return rot.slice(0, 3);
  }
  const recentTitles = (extra = []) => [...events.filter(e => e.type === "recipe.saved" || e.type === "meal.cooked").slice(-8).map(e => e.recipe?.title || e.title).filter(Boolean), ...extra];
  async function makeMeal(more = false) {
    const stock = C.stockContext(state, place);
    if (!stock.count) { session = { error: "There's nothing in this kitchen yet. Add what you've got first (＋ Add on the Kitchen tab)." }; render(); return; }
    const avoid = more ? (session?.ideas || []).map(i => i.title) : [];
    session = { phase: "ideas", opts: { ...cookOpts } }; render();
    try {
      const cuisines = cuisinesFor();
      const teach = map ? L.teachNext(map, L.exposure(events, state.undone), { cuisine: cuisines[0] }) : null;
      const req = C.ideasRequest({ stock, kit: state.kit, opts: withPantry(cookOpts), cuisines, recent: recentTitles(avoid), teach, friend: N.moveLines(nbook().moves).concat(N.recipeLines(nbook().sources)), feedback: C.feedbackLines(events.filter(e => !state.undone.has(e.id))) });
      const r = await askChecked({ kind: "ideas", ...req, schema: C.IDEAS_SCHEMA, est: C.IDEAS_EST, maxTokens: 4000, effort: "low",
        check: d => { const c = checkIdeas(d, { state, place, opts: cookOpts, map, allowBuy: C.allowsBuying(cookOpts, stock) }); return { ok: c.ideas.length > 0, problems: c.problems, value: c.ideas }; } });
      session = { phase: null, opts: { ...cookOpts }, ideas: r.value, picked: 0, gbp: r.gbp, place };
    } catch (e) { session = { error: e instanceof AiUnavailable ? e.message : `Couldn't make ideas: ${e.message}` }; }
    await saveSession(); render();
  }
  async function writeRecipe(gone = []) {
    const idea = session?.ideas?.[session.picked ?? 0];
    if (!idea) return;
    const opts = withPantry({ ...session.opts, nights: session.opts.nights === "auto" ? Math.max(1, Math.min(3, idea.nights || 1)) : +session.opts.nights });   // the recipe covers the nights its idea said (D84)
    if (gone.length) opts.text = `${opts.text ? opts.text + ". " : ""}Not in the kitchen any more: ${gone.join(", ")}. Leave them out or swap them for something that is there.`;
    const keep = { ...session };
    session = { ...keep, phase: "recipe", error: null }; render();
    try {
      const stock = C.stockContext(state, place);
      const friend = nbook().moves;
      const req = C.recipeRequest({ idea, stock, kit: state.kit, opts, mapList: map ? L.mapLines(map) : null, met: L.metIds(L.exposure(events, state.undone)), friend: N.moveLines(friend), named: L.namedIds(L.levels(events, state.undone)), feedback: C.feedbackLines(events.filter(e => !state.undone.has(e.id))) });
      const r = await askChecked({ kind: "recipe", ...req, schema: C.RECIPE_SCHEMA, est: C.RECIPE_EST, maxTokens: 16000, effort: "medium",
        check: d => { const c = checkRecipe(C.fromFlat(d), { state, place, opts, kit: state.kit, map, friend }); return { ok: !c.problems.length, problems: c.problems, value: c.recipe, notes: c.notes }; } });
      session = { ...keep, phase: null, recipe: r.value, notes: r.notes, gbp: r.gbp };
      await commit([["recipe.saved", { recipe: r.value, place, opts }]]);
      if (route() === "cook") location.hash = "#/recipe"; else toast.show(`Recipe ready: ${r.value.title}`);
      await saveSession();
    } catch (e) { session = { ...keep, phase: null, error: e instanceof AiUnavailable ? e.message : `Couldn't write the recipe: ${e.message}` }; await saveSession(); render(); }
  }

  // ---- easy upkeep (docs/17) ----
  const paintCooked = () => sheet.isOpen && sheetFor?.kind === "cooked" && sheet.update(V.cookedSheet(cooked, { aiReady: aiReady() }));
  function openCooked() { toast.hide(); cooked = { phase: "ask", text: "" }; sheetFor = { kind: "cooked" }; sheet.open(V.cookedSheet(cooked, { aiReady: aiReady() }), { closed: () => { sheetFor = null; cooked = null; } }); setTimeout(() => $("#cookedtext")?.focus(), 80); }
  async function workOutCooked() {
    const text = ($("#cookedtext")?.value || "").trim();
    if (!text) return;
    cooked = { phase: "thinking", text }; paintCooked();
    try {
      const stock = C.stockContext(state, place);
      const req = U.cookedRequest(text, stock.lines);
      const r = await callJson({ key: apiKey, events, model: C.DEFAULT_MODEL, system: req.system, content: [{ type: "text", text: req.text }], schema: U.COOKED_SCHEMA,
        maxTokens: 3000, effort: "low", estUsd: estimateUsd(C.DEFAULT_MODEL, { textTokens: 2500, maxOut: 3000 }), kind: "i cooked", record: (type, data) => commit([[type, data]]) });
      if (!cooked) return;
      cooked = { phase: "review", text, gbp: r.gbp, ...U.checkCooked(r.data, state, place) };
    } catch (e) { if (!cooked) return; cooked = { phase: "ask", text }; toast.show(e instanceof AiUnavailable ? e.message : `Couldn't work it out: ${e.message}`); }
    paintCooked();
  }
  async function saveCooked() {
    const c = cooked; if (!c) return;
    const title = c.hand ? ($("#cookedtitle")?.value || "").trim() || "A meal" : c.title;
    sheet.close();
    await commit(U.cookedEvents({ rows: c.rows, title, cuisine: c.cuisine, text: c.text, place, meal: !c.used }), { undoText: c.used ? "Kitchen updated" : `Logged: ${title}` });
  }
  // the Used bar (D81): sure changes go straight in (with Undo); only guesses ask
  async function usedQuick(text) {
    if (!text) return;
    if (!aiReady()) { cooked = { phase: "review", hand: true, used: true, text, title: "", rows: U.handRows(state, place) }; sheetFor = { kind: "cooked" }; sheet.open(V.cookedSheet(cooked, { aiReady: false }), { closed: () => { sheetFor = null; cooked = null; } }); return; }
    const input = $("#usedtext"); if (input) { input.value = ""; input.placeholder = "Working it out…"; }
    try {
      const stock = C.stockContext(state, place), req = U.cookedRequest(text, stock.lines);
      const r = await callJson({ key: apiKey, events, model: C.DEFAULT_MODEL, system: req.system, content: [{ type: "text", text: req.text }], schema: U.COOKED_SCHEMA,
        maxTokens: 3000, effort: "low", estUsd: estimateUsd(C.DEFAULT_MODEL, { textTokens: 2500, maxOut: 3000 }), kind: "used", record: (type, data) => commit([[type, data]]) });
      const { rows } = U.checkCooked(r.data, state, place), { sure, unsure } = U.splitSure(rows);
      const words = sure.map(x => `${x.name} → ${x.to}`).join(", ");
      if (sure.length) await commit(U.cookedEvents({ rows: sure, place, meal: false }), { undoText: `Used: ${words}` });
      if (unsure.length) { cooked = { phase: "review", used: true, text, rows: unsure, applied: words, gbp: r.gbp }; sheetFor = { kind: "cooked" }; sheet.open(V.cookedSheet(cooked, { aiReady: true }), { closed: () => { sheetFor = null; cooked = null; } }); }
      if (!sure.length && !unsure.length) toast.show("Nothing in the kitchen matched that.");
    } catch (e) { toast.show(e instanceof AiUnavailable ? e.message : `Couldn't work it out: ${e.message}`); if (input) input.value = text; }
    if (input) input.placeholder = "Used something? e.g. toast and 2 eggs";
  }
  // the check before shopping (D80)
  let shopRows = null;
  function openShopCheck() { toast.hide(); shopRows = U.shopCheckRows(state, place); sheetFor = { kind: "shopcheck" }; sheet.open(V.shopCheckSheet(shopRows), { closed: () => { sheetFor = null; shopRows = null; } }); }
  // the check before cooking (D80)
  let cookCheck = null;
  function openCookCheck() {
    const idea = session?.ideas?.[session.picked ?? 0]; if (!idea) return;
    const items = (idea.uses || []).map(id => { const p = state.products.get(id); const row = K.kitchenView(state, place).byLocation; const r = Object.values(row).flat().find(x => x.id === id);
      return p && r ? { id, name: p.name, estimated: r.estimated || null, gone: false } : null; }).filter(Boolean);
    if (!items.length) return writeRecipe();
    cookCheck = { items }; sheetFor = { kind: "cookcheck" };
    sheet.open(V.cookCheckSheet(cookCheck), { closed: () => { sheetFor = null; cookCheck = null; } });
  }
  function openFridgeCheck() {
    toast.hide(); sheetFor = { kind: "fridge" };
    sheet.open(V.fridgeCheckSheet(K.kitchenView(state, place).toCheck), { closed: () => { sheetFor = null; } });
  }
  async function getInspired() {
    inspiring = true; renderKitchenList();
    try {
      const stock = C.stockContext(state, place);
      const r = await callJson({ key: apiKey, events, model: C.DEFAULT_MODEL, system: U.INSPIRE_SYSTEM, content: [{ type: "text", text: `Their kitchen:\n${stock.lines.join("\n")}\nAlways there: ${stock.always.map(l => l.split(" | ")[1]).join(", ")}` }],
        schema: U.INSPIRE_SCHEMA, maxTokens: 2500, effort: "low", estUsd: estimateUsd(C.DEFAULT_MODEL, { textTokens: 2000, maxOut: 2500 }), kind: "inspire", record: (type, data) => commit([[type, data]]) });
      inspire = U.checkInspire(r.data, state);
      if (!inspire.length) toast.show("Nothing suitable came back. Try again later.");
      await store.setMeta("inspire", inspire);
    } catch (e) { toast.show(e instanceof AiUnavailable ? e.message : `Couldn't get ideas: ${e.message}`); }
    inspiring = false; renderKitchenList();
  }

  // ---- plan it yourself (docs/18 §6) ----
  const savePlan = () => store.setMeta("plan", plan);
  async function coachPlan() {
    const text = ($("#plantext")?.value || "").trim(); if (!text || !map) return;
    plan = { ...(plan || {}), text, busy: true, coach: null }; render();
    try {
      const stock = C.stockContext(state, place), model = C.cookPrefs(events).coachModel, focus = plan.focus ? map.byId.get(plan.focus) : null;
      const r = await callJson({ key: apiKey, events, model, system: L.COACH_SYSTEM, schema: L.COACH_SCHEMA, maxTokens: 4000, effort: "low",
        content: [{ type: "text", text: L.coachText({ plan: text, focus, stockLines: stock.lines, alwaysNames: stock.always.map(l => l.split(" | ")[1]), kitNames: C.kitNames(state.kit), mapList: L.mapLines(map), friend: N.moveLines(nbook().moves) }) }],
        estUsd: estimateUsd(model, { textTokens: 4000, maxOut: 4000 }), kind: "coaching", record: (type, data) => commit([[type, data]]) });
      const c = L.checkCoach(r.data, map, notVegetarian);
      c.useNames = c.uses.map(id => [id, map.byId.get(id).name]); c.soundNames = c.sound_for.map(id => map.byId.get(id).name);
      plan = { ...plan, busy: false, coach: c, gbp: r.gbp };
      if (c.sound_for.length) await commit(L.coachEvents(c, text));
    } catch (e) { plan = { ...plan, busy: false }; toast.show(e instanceof AiUnavailable ? e.message : `Couldn't coach that: ${e.message}`); }
    await savePlan(); render();
  }
  async function writeUpPlan() {
    if (!plan?.coach) return;
    planWriting = true; render();
    try {
      const opts = withPantry({ ...DEFAULT_OPTS, people: cookOpts.people, nights: cookOpts.nights === "auto" ? "auto" : +cookOpts.nights, text: plan.text });
      const idea = L.planIdea(plan.coach, plan.text, plan.focus), friend = nbook().moves;
      const req = C.recipeRequest({ idea, stock: C.stockContext(state, place), kit: state.kit, opts, mapList: L.mapLines(map), met: L.metIds(L.exposure(events, state.undone)), friend: N.moveLines(friend), named: L.namedIds(L.levels(events, state.undone)) });
      const r = await askChecked({ kind: "recipe", ...req, schema: C.RECIPE_SCHEMA, est: C.RECIPE_EST, maxTokens: 16000, effort: "medium",
        check: d => { const c = checkRecipe(C.fromFlat(d), { state, place, opts, kit: state.kit, map, friend }); return { ok: !c.problems.length, problems: c.problems, value: c.recipe, notes: c.notes }; } });
      session = { recipe: r.value, notes: r.notes, gbp: r.gbp, fromPlan: true };
      await commit([["recipe.saved", { recipe: r.value, place, opts, fromPlan: true }]]);
      await saveSession();
      planWriting = false;
      if (route() === "plan") location.hash = "#/recipe"; else toast.show(`Recipe ready: ${r.value.title}`);
    } catch (e) { planWriting = false; toast.show(e instanceof AiUnavailable ? e.message : `Couldn't write it up: ${e.message}`); render(); }
  }

  // ---- talking about a meal (D86) ----
  async function sendChat(threadId, text, { recipe, meal = null, stepIndex = null }) {
    text = String(text || "").trim(); if (!text || !map) return;
    await commit([["chat.msg", { thread: threadId, role: "cook", text: text.slice(0, 1500) }]]);
    chatBusy = threadId; render(); paintAsk();
    try {
      const stock = C.stockContext(state, place);
      const r = await callJson({ key: apiKey, events, model: C.DEFAULT_MODEL, system: Ch.CHAT_SYSTEM, schema: Ch.CHAT_SCHEMA, maxTokens: 2000, effort: "low",
        content: [{ type: "text", text: Ch.chatText({ recipe, meal, stepIndex, history: Ch.thread(events, state.undone, threadId), stockLines: stock.lines, mapList: L.mapLines(map) }) }],
        estUsd: estimateUsd(C.DEFAULT_MODEL, { textTokens: 5000, maxOut: 2000 }), kind: "conversation", record: (type, data) => commit([[type, data]]) });
      const ok = Ch.checkChat(r.data, map);
      if (ok) await commit([["chat.msg", { thread: threadId, role: "ai", text: ok.reply, map_id: ok.map_id }]]);
    } catch (e) { toast.show(e instanceof AiUnavailable ? e.message : `Couldn't answer: ${e.message}`); }
    chatBusy = null; render(); paintAsk();
  }
  const mealContext = id => { const meal = events.find(e => e.id === id); const rec = meal?.recipeId ? events.find(e => e.id === meal.recipeId)?.recipe : null; return { meal, recipe: rec }; };
  const askThread = () => `cook:${run?.recipeEventId || run?.startedAt}`;
  const paintAsk = () => { if (sheetFor?.kind === "ask") sheet.update(V.askSheet(Ch.thread(events, state.undone, askThread()), { busy: chatBusy === askThread(), aiReady: aiReady() })); };

  // ---- the friend's notebook (docs/18 §7) ----
  const paintNote = () => sheet.isOpen && sheetFor?.kind === "note" && sheet.update(V.noteSheet(note, { label: nbook().label }));
  function openNote() { toast.hide(); note = { phase: "paste", text: "" }; sheetFor = { kind: "note" }; sheet.open(V.noteSheet(note, { label: nbook().label }), { closed: () => { sheetFor = null; note = null; } }); setTimeout(() => $("#notetext")?.focus(), 80); }
  async function readNote() {
    const text = ($("#notetext")?.value || "").trim(); if (!text || !map) return;
    note = { phase: "reading", text }; paintNote();
    try {
      const r = await callJson({ key: apiKey, events, model: C.DEFAULT_MODEL, system: N.NOTE_SYSTEM, content: [{ type: "text", text: N.noteText(text, L.mapLines(map)) }], schema: N.NOTE_SCHEMA,
        maxTokens: 3000, effort: "low", estUsd: estimateUsd(C.DEFAULT_MODEL, { textTokens: 2500 + text.length / 3, maxOut: 3000 }), kind: "notebook", record: (type, data) => commit([[type, data]]) });
      if (!note) return;
      note = { phase: "review", text, ...N.checkMoves(r.data, map, notVegetarian) };
      if (!note.moves.length && note.recipe) note.recipeOnly = true;
    } catch (e) { if (!note) return; note = { phase: "paste", text }; toast.show(e instanceof AiUnavailable ? e.message : `Couldn't read it: ${e.message}`); }
    paintNote();
  }
  async function saveNote() {
    const n = note; if (!n) return;
    sheet.close();
    const kept = n.moves.filter(m => m.keep);
    const [add] = await commit([["notebook.add", { title: n.title, text: n.text, ...(n.recipe ? { recipe: n.recipe } : {}) }]]);
    if (kept.length) await commit(kept.map(m => ["friend.move", { source: add.id, kind: m.kind, text: m.text, applies_to: m.applies_to, map_id: m.map_id }]));
    toast.show(n.recipe ? `Saved ${n.recipe.name}${kept.length ? ` and ${kept.length} move${kept.length === 1 ? "" : "s"}` : ""}` : `Kept ${kept.length} move${kept.length === 1 ? "" : "s"}`, () => commit([K.undo(add.id)]));
    location.hash = `#/her/${add.id}`;
  }
  const herId = () => decodeURIComponent(location.hash.split("/").slice(2).join("/"));
  async function readHer() {           // an older entry, read again for its recipe (D88)
    const src = nbook().sources.find(s => s.id === herId()); if (!src?.text || !map) return;
    herBusy = src.id; render();
    try {
      const r = await callJson({ key: apiKey, events, model: C.DEFAULT_MODEL, system: N.NOTE_SYSTEM, content: [{ type: "text", text: N.noteText(src.text, L.mapLines(map)) }], schema: N.NOTE_SCHEMA,
        maxTokens: 3000, effort: "low", estUsd: estimateUsd(C.DEFAULT_MODEL, { textTokens: 2500 + src.text.length / 3, maxOut: 3000 }), kind: "notebook", record: (type, data) => commit([[type, data]]) });
      const rec = N.checkHerRecipe(r.data?.recipe, notVegetarian);
      if (rec) await commit([["notebook.recipe", { source: src.id, recipe: rec }]], { undoText: `Kept as a recipe: ${rec.name}` });
      else toast.show("That doesn't read as a recipe (no ingredients and method).");
    } catch (e) { toast.show(e instanceof AiUnavailable ? e.message : `Couldn't read it: ${e.message}`); }
    herBusy = null; render();
  }
  async function cookHer() {           // her recipe, written up her way (D88)
    const src = nbook().sources.find(s => s.id === herId()); if (!src?.recipe) return;
    const label = nbook().label, idea = { ...N.herIdea(src, label), herText: N.herText(src.recipe, label) };
    session = { opts: { ...cookOpts, nights: 1 }, ideas: [idea], picked: 0, place };
    location.hash = "#/cook";
    await writeRecipe();
  }
  async function removeHer() {         // one undo of the entry; its moves go with it (D89)
    const src = nbook().sources.find(s => s.id === herId()); if (!src) return;
    location.hash = "#/notebook";
    await commit([K.undo(src.id)], { undoText: `Removed ${src.recipe?.name || src.title}` });
  }

  // ---- choosing the recipe model (docs/16 step 3d) ----
  const saveCmp = () => store.setMeta("compare", cmp);
  async function runCompare() {
    cmp.phase = "running"; cmp.error = null; await saveCmp(); render();
    try {
      for (const r of cmp.rounds) {
        const opts = withPantry({ ...r.opts });
        if (!r.idea) {
          const teach = map ? L.teachNext(map, L.exposure(events, state.undone), { cuisine: r.cuisine }) : null;
          const req = C.ideasRequest({ stock: C.stockContext(state, place), kit: state.kit, opts, cuisines: [r.cuisine], recent: recentTitles(cmp.rounds.map(x => x.idea?.title).filter(Boolean)), teach });
          const got = await askChecked({ kind: "compare", ...req, model: C.DEFAULT_MODEL, schema: C.IDEAS_SCHEMA, est: C.IDEAS_EST, maxTokens: 4000, effort: "low",
            check: d => { const c = checkIdeas(d, { state, place, opts, map }); return { ok: c.ideas.length > 0, problems: c.problems, value: c.ideas }; } });
          r.idea = got.value[0]; cmp.spentGbp += got.gbp; await saveCmp(); render();
        }
        for (const m of Cmp.MODEL_IDS) {
          if (r.recipes[m]) continue;
          const req = C.recipeRequest({ idea: r.idea, stock: C.stockContext(state, place), kit: state.kit, opts, mapList: map ? L.mapLines(map) : null, met: L.metIds(L.exposure(events, state.undone)), named: L.namedIds(L.levels(events, state.undone)) });
          try {
            const got = await askChecked({ kind: "compare", ...req, model: m, schema: C.RECIPE_SCHEMA, est: C.RECIPE_EST, maxTokens: 16000, effort: "medium",
              check: d => { const c = checkRecipe(C.fromFlat(d), { state, place, opts, kit: state.kit, map }); return { ok: !c.problems.length, problems: c.problems, value: c.recipe, notes: c.notes }; } });
            r.recipes[m] = { recipe: got.value, gbp: got.gbp }; cmp.spentGbp += got.gbp;
          } catch (e) {
            if (e instanceof AiUnavailable) throw e;
            r.recipes[m] = { error: e.message.replace(/^CupboardCalc checked the reply and couldn't use it: /, ""), gbp: 0 };
          }
          await saveCmp(); render();
        }
      }
      cmp.phase = "judging"; cmp.idx = 0;
    } catch (e) { cmp.phase = "paused"; cmp.error = e.message; }
    await saveCmp(); render();
  }

  // ---- the cooking screen (docs/16 step 3b) ----
  let wakeLock = null, audio = null;
  const saveRun = () => store.setMeta("cookRun", run);
  async function keepAwake() {
    if (wakeLock || !("wakeLock" in navigator) || document.visibilityState !== "visible") return;
    try { wakeLock = await navigator.wakeLock.request("screen"); wakeLock.addEventListener("release", () => { wakeLock = null; }); render(false); } catch { wakeLock = null; }
  }
  function letSleep() { wakeLock?.release().catch(() => {}); wakeLock = null; }
  function unlockSound() { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume?.(); } catch {} }
  function ring(labels) {
    try {
      if (audio) for (let i = 0; i < 3; i++) {
        const o = audio.createOscillator(), g = audio.createGain(), t0 = audio.currentTime + i * 0.35;
        o.frequency.value = 880; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.4, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.25);
        o.connect(g).connect(audio.destination); o.start(t0); o.stop(t0 + 0.3);
      }
    } catch {}
    navigator.vibrate?.([300, 150, 300]);
    if ("Notification" in window && Notification.permission === "granted" && document.visibilityState !== "visible")
      navigator.serviceWorker?.getRegistration().then(reg => reg?.showNotification("CupboardCalc timer", { body: `${labels.join(", ")}: done`, tag: "cupboardcalc-timer" })).catch(() => {});
  }
  setInterval(async () => {
    if (!run) return;
    const due = Run.toRing(run);
    if (due.length) { ring(run.timers.filter(t => due.includes(t.step)).map(t => t.label)); run = Run.markRang(run, due); await saveRun(); }
    if (route() === "cooking") render(false);
  }, 1000);
  async function cookAction(fn) { run = fn(run); await saveRun(); render(false); }
  async function startCooking() {
    if (!session?.recipe) return;
    unlockSound();
    if (!/iPhone|iPad/.test(navigator.userAgent) && "Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
    const saved = [...events].reverse().find(e => e.type === "recipe.saved" && e.recipe?.title === session.recipe.title);
    run = Run.startRun(session.recipe, Date.now(), saved?.id || null);
    await saveRun();
    location.hash = "#/cooking";
  }
  const saveFinishing = () => store.setMeta("finishing", finishing);
  async function finishCooking() {
    const r = run.recipe;
    finishing = { recipe: r, recipeId: run.recipeEventId, place, startedAt: run.startedAt, rows: F.usedRows(r, state, place), rating: null, note: "",
      leftovers: { portions: F.leftoverPortions(r), freeze: false } };
    run = null; letSleep();
    location.hash = "#/finish";
    await saveRun(); await saveFinishing();
  }
  async function saveFinish(touchKitchen) {
    const f = finishing; if (!f) return;
    const list = F.finishEvents({ recipe: f.recipe, recipeId: f.recipeId, place: f.place, rows: touchKitchen ? f.rows : [], rating: f.rating, note: f.note,
      leftovers: touchKitchen ? f.leftovers : null, startedAt: f.startedAt });
    finishing = null; location.hash = "#/journal";
    await saveFinishing(); await store.snapshot("before finishing a meal");
    const made = await commit(list, { undoText: touchKitchen ? "Meal saved, kitchen updated" : "Meal saved" });
    const meal = made.find(e => e.type === "meal.cooked");
    if (meal?.note && aiReady() && map) {
      location.hash = `#/chat/${meal.id}`;            // the reply opens a conversation the cook can carry on (D86)
      chatBusy = meal.id; render();
      reflect(meal, f.recipe).catch(e => console.warn("reflect", e)).finally(() => { chatBusy = null; render(); });
    }
  }
  async function reflect(meal, recipe) {
    const r = await callJson({ key: apiKey, events, model: C.DEFAULT_MODEL, system: L.REFLECT_SYSTEM, schema: L.REFLECT_SCHEMA, maxTokens: 1500, effort: "low",
      content: [{ type: "text", text: L.reflectText({ note: meal.note, title: meal.title, lesson: recipe.lesson?.name, mapList: L.mapLines(map) }) }],
      estUsd: estimateUsd(C.DEFAULT_MODEL, { textTokens: 2500, maxOut: 1500 }), kind: "reflection", record: (type, data) => commit([[type, data]]) });
    const ok = L.checkReflect(r.data, map);
    if (ok) await commit([["meal.reflection", { meal: meal.id, ...ok }]]);
  }

  // ---- swipe (phone): drag a row left to show its quick actions ----
  let drag = null;
  app.addEventListener("pointerdown", e => {
    const item = e.target.closest(".item[data-pid]");
    app.querySelectorAll(".item.swiped").forEach(el => { if (el !== item) el.classList.remove("swiped"); });
    if (!item || e.pointerType === "mouse" || e.target.closest(".acts")) return;
    drag = { item, x: e.clientX, y: e.clientY, dx: 0 };
    item.classList.add("dragging");
  });
  app.addEventListener("pointermove", e => {
    if (!drag) return;
    drag.dx = e.clientX - drag.x;
    if (Math.abs(e.clientY - drag.y) > 24 && Math.abs(drag.dx) < 24) { drag.item.classList.remove("dragging"); drag.item.querySelector(".it-main").style.transform = ""; drag = null; return; }
    const base = drag.item.classList.contains("swiped") ? -148 : 0;
    drag.item.querySelector(".it-main").style.transform = `translateX(${Math.min(0, Math.max(-160, base + drag.dx))}px)`;
  });
  app.addEventListener("pointerup", () => {
    if (!drag) return;
    const { item, dx } = drag; drag = null;
    item.classList.remove("dragging");
    item.querySelector(".it-main").style.transform = "";
    if (dx < -50) { item.classList.add("swiped"); item.dataset.swiped = "1"; }
    else if (dx > 30) item.classList.remove("swiped");
    if (Math.abs(dx) > 6) item.dataset.dragged = "1";
  });
  app.addEventListener("contextmenu", e => { const item = e.target.closest(".item[data-pid], .chip[data-pid]"); if (item) { e.preventDefault(); openItem(item.dataset.pid); } });

  // ---- clicks ----
  app.addEventListener("click", async e => {
    const li = e.target.closest("li[data-goto]");
    if (li && run && route() === "cooking") return cookAction(r => Run.goTo(r, +li.dataset.goto));
    const b = e.target.closest("button, .item[data-pid], .chip[data-pid], a");
    if (!b) return;
    const d = b.dataset;
    // a row's quick actions
    if (b.closest(".acts")) {
      const pid = b.closest(".item").dataset.pid, p = state.products.get(pid), it = state.stock.get(place)?.get(pid);
      if (d.act === "low") await commit([K.setLevel(place, pid, "low")], { undoText: `${p.name} → low` });
      else if (d.act === "out") await commit([p.amount === "count" ? K.setCount(place, pid, 0) : K.setLevel(place, pid, "out")], { undoText: `${p.name} → out` });
      else if (d.act === "minus") await commit([K.setCount(place, pid, (it?.count || 1) - 1)], { undoText: `${p.name} → ${Math.max(0, (it?.count || 1) - 1)}` });
      return;
    }
    if (b.matches(".item[data-pid], .chip[data-pid]")) {
      if (b.dataset.dragged) { delete b.dataset.dragged; return; }
      if (b.classList.contains("swiped")) { b.classList.remove("swiped"); return; }
      openItem(b.dataset.pid); return;
    }
    // the item sheet
    if (sheetFor?.kind === "item" && b.closest(".sheet")) {
      if (d.action === "ingcard") return writeCard(sheetFor.pid);
      const pid = sheetFor.pid, p = state.products.get(pid), it = state.stock.get(place)?.get(pid);
      if (d.level) await commit([K.setLevel(place, pid, d.level)], { undoText: `${p.name} → ${d.level}` });
      else if (d.count) await commit([K.setCount(place, pid, (it?.count || 0) + +d.count)], { undoText: `${p.name} → ${Math.max(0, (it?.count || 0) + +d.count)}` });
      else if (d.setCount) await commit([K.setCount(place, pid, +d.setCount)], { undoText: `${p.name} → out` });
      else if (d.move) await commit([K.moveItem(place, pid, d.move)], { undoText: `${p.name} moved` });
      else if (d.usenow) await commit([["stock.flag", { place, product: pid, useNow: d.usenow === "1" }]], { undoText: d.usenow === "1" ? `${p.name}: use it soon` : `${p.name}: not urgent` });
      else if (d.usebyClear) await commit([["stock.useby", { place, product: pid, date: null }]], { undoText: "Use-by cleared" });
      return;
    }
    // receipt review
    if (pending?.answers && b.closest("#view")) {
      const a = pending.answers[pending.idx];
      if (d.rqIgnore !== undefined && a) { a.ignore = !a.ignore; return reviewChanged(); }
      if (d.rqLoc && a) { a.location = d.rqLoc; return reviewChanged(); }
      if (d.rqCounted && a) { a.counted = d.rqCounted === "1"; return reviewChanged(); }
      if (d.rqPack && a) { a.perPack = Math.min(48, Math.max(1, a.perPack + +d.rqPack)); return reviewChanged(); }
      if (d.rqVeg && a) { a.vegCheck = d.rqVeg === "1"; return reviewChanged(); }
      if (d.rqNext !== undefined) { pending.idx++; return reviewChanged(); }
      if (d.rqBack !== undefined) { pending.idx = Math.max(0, pending.idx - 1); return reviewChanged(); }
      if (d.rqSave !== undefined) {
        const list = R.receiptEvents({ receipt: pending.receipt, matched: pending.matched, answers: pending.answers, place, products: state.products, usd: pending.usd });
        const n = list.filter(([t]) => t === "stock.add").length;
        pending = null; location.hash = "#/kitchen";
        await store.snapshot("before receipt"); await savePending();
        await commit(list, { undoText: `Receipt added: ${n} item${n === 1 ? "" : "s"}` });
        return;
      }
    }
    if (d.rqCancel !== undefined) { pending = null; location.hash = "#/kitchen"; await savePending(); return; }   // move first: never pull the cook back after they've gone elsewhere
    // cooking screen
    if (run && route() === "cooking") {
      if (d.action === "stepnext") return cookAction(r => Run.next(r));
      if (d.action === "stepback") return cookAction(Run.back);
      if (d.action === "starttimer") { unlockSound(); return cookAction(r => Run.startTimer(r)); }
      if (d.action === "tasted") return cookAction(r => ({ ...r, tasted: [...r.tasted, Run.step(r).id] }));
      if (d.tans || d.pans) {
        const { run: r2, rec } = Run.answer(run, d.tans ? "taste" : "predict", +(d.tans || d.pans));
        run = r2; await saveRun(); render(false);
        if (rec?.map_id) await commit([["learn.answer", { map_id: rec.map_id, kind: rec.kind, right: rec.right, recipe: run.recipe.title }]]);
        return;
      }
      if (d.action === "pskip") return cookAction(Run.skipPredict);
      if (d.action === "hint") {
        const st = Run.step(run);
        run = { ...run, hinted: [...(run.hinted || []), st.id] }; await saveRun(); render(false);
        if (st.map_id && run.recipeEventId) await commit([["learn.hint", { map_id: st.map_id, recipeId: run.recipeEventId }]]);
        return;
      }
      if (d.tclear) return cookAction(r => Run.clearTimer(r, d.tclear));
      if (d.tplus) return cookAction(r => Run.addMinute(r, d.tplus));
      if (d.cuedone) return cookAction(r => Run.doneCue(r, d.cuedone));
      if (d.action === "leavecook") { location.hash = "#/cook"; return; }
      if (d.action === "askcook") { toast.hide(); sheetFor = { kind: "ask" }; sheet.open(V.askSheet(Ch.thread(events, state.undone, askThread()), { busy: false, aiReady: aiReady() }), { closed: () => { sheetFor = null; } }); setTimeout(() => $("#asktext")?.focus(), 80); return; }
      if (d.action === "pausecook") return cookAction(r => Run.pause(r));
      if (d.action === "resumecook") return cookAction(r => Run.resume(r));
      if (d.action === "lineup") return cookAction(r => Run.lineUp(r));
      if (d.action === "gotoplan") { const ck = Run.clock(run); if (ck.doing) return cookAction(r => Run.goTo(r, ck.doing.index)); return; }
      if (d.action === "finishcook") return finishCooking();
    }
    if (d.action === "startcook") return startCooking();
    // finishing
    if (finishing && route() === "finish") {
      if (d.star) { finishing.rating = +d.star === finishing.rating ? null : +d.star; await saveFinishing(); return render(); }
      if (d.frow) { const row = finishing.rows.find(x => x.id === d.frow); row.to = Math.max(0, row.to + +d.fdelta); await saveFinishing(); return render(); }
      if (d.flevel) { const [id, l] = d.flevel.split(":"); finishing.rows.find(x => x.id === id).to = l; await saveFinishing(); return render(); }
      if (d.lfreeze) { finishing.leftovers.freeze = d.lfreeze === "1"; if (!finishing.leftovers.portions) finishing.leftovers.portions = F.leftoverPortions(finishing.recipe); await saveFinishing(); return render(); }
      if (d.lnone !== undefined) { finishing.leftovers.portions = 0; await saveFinishing(); return render(); }
      if (d.action === "finishsave") return saveFinish(true);
      if (d.action === "finishskip") return saveFinish(false);
    }
    // review
    if (route() === "review" && review) {
      if (d.action === "reveal") { review.shown = true; return render(); }
      if (d.review) {
        const c = review.queue[review.idx], right = d.review === "1";
        review.results.push(right); review.idx++; review.shown = false;
        render();
        return commit([["card.review", { card: c.id, map_id: c.map_id, right }]]);
      }
    }
    // easy upkeep
    if (d.action === "noteadd") return openNote();
    if (d.action === "cookher") return cookHer();
    if (d.action === "readher") return readHer();
    if (d.action === "removeher") return removeHer();
    if (d.action === "planwrite") return writeUpPlan();
    if (d.spices !== undefined && route() === "settings") return commit([["pantry.spices", { on: !C.cookPrefs(events).spices }]], { undoText: "Herbs and spices setting changed" });
    if (d.portion) { const pr = C.cookPrefs(events); return commit([["cook.portion", { size: d.portion, about: pr.about }]], { undoText: "Portion size changed" }); }
    if (d.coachmodel) return commit([["coach.model", { model: d.coachmodel }]], { undoText: "Coaching model changed" });
    if (note?.phase === "review" && b.closest(".sheet")) {
      if (d.notekeep) { const m = note.moves[+d.notekeep]; m.keep = !m.keep; return paintNote(); }
      if (d.action === "notesave") return saveNote();
    }
    if (d.action === "icooked") return openCooked();
    if (d.action === "cookedhand") { cooked = { phase: "review", hand: true, text: $("#cookedtext")?.value || "", title: "", rows: U.handRows(state, place) }; return paintCooked(); }
    if (cooked?.phase === "review" && b.closest(".sheet") && !cookCheck) {
      const row = id => cooked.rows.find(r => r.id === id);
      if (d.cr) { const [id, n] = d.cr.split(":"); const r = row(id); r.to = Math.max(0, r.to + +n); r.keep = true; return paintCooked(); }
      if (d.crlvl) { const [id, l] = d.crlvl.split(":"); const r = row(id); r.to = l; r.keep = true; return paintCooked(); }
      if (d.crkeep) { const r = row(d.crkeep); r.keep = !r.keep; return paintCooked(); }
      if (d.action === "cookedsave") return saveCooked();
    }
    if (d.action === "fridgecheck") return openFridgeCheck();
    if (d.action === "shopcheck") return openShopCheck();
    if (d.sc && shopRows) {
      const [id, l] = d.sc.split(":"), p = state.products.get(id), row = shopRows.find(r => r.id === id), it = state.stock.get(place)?.get(id);
      const ev = p.amount === "count" ? K.setCount(place, id, l === "out" ? 0 : Math.max(1, it?.count || 1)) : K.setLevel(place, id, l);
      row.done = l; await commit([ev]); if (sheetFor?.kind === "shopcheck") sheet.update(V.shopCheckSheet(shopRows)); return;
    }
    if (d.fc) {
      const [id, what] = d.fc.split(":"), p = state.products.get(id), name = p?.name || "Item";
      const ev = what === "still" ? ["stock.checked", { place, product: id }] : what === "now" ? ["stock.flag", { place, product: id, useNow: true }]
        : p?.amount === "count" ? K.setCount(place, id, 0) : K.setLevel(place, id, "out");
      await commit([ev], { undoText: `${name}: ${what === "still" ? "still good" : what === "now" ? "use now" : "gone"}` });
      if (sheetFor?.kind === "fridge") sheet.update(V.fridgeCheckSheet(K.kitchenView(state, place).toCheck));
      return;
    }
    if (d.action === "inspire") return getInspired();
    if (d.inspireadd) { inspire = (inspire || []).filter(i => i.ingredient !== d.inspireadd); await store.setMeta("inspire", inspire.length ? inspire : null); return commit([["shop.add", { name: d.inspireadd, why: "to try" }]], { undoText: `${d.inspireadd} added to the list` }); }
    if (d.action === "buyall" && session?.recipe) { const items = session.recipe.ingredients.filter(i => i.to_buy); return commit(items.map(i => ["shop.add", { name: i.name, from: session.recipe.title }]), { undoText: `${items.length} added to the shopping list` }); }
    // comparing models
    if (route() === "compare") {
      if (d.action === "cmpask") { cmpConfirm = true; return render(); }
      if (d.action === "cmpcancel") { cmpConfirm = false; return render(); }
      if (d.action === "cmprun") {
        cmpConfirm = false;
        const seed = Date.now() % 100000;
        cmp = { phase: "running", spentGbp: 0, idx: 0, rounds: Cmp.situations(C.rotation(C.cookPrefs(events).cuisines, events).map(x => x.cuisine))
          .map((x, i) => ({ ...x, idea: null, recipes: {}, judged: { best: null, good: {} }, order: Cmp.blindOrder(seed + i * 7919) })) };
        return runCompare();
      }
      if (d.action === "cmpcontinue") return runCompare();
      if (d.action === "cmpjudge") { cmp.phase = "judging"; cmp.idx = 0; await saveCmp(); return render(); }
      if (d.cmpgo) { cmp.idx = +d.cmpgo; await saveCmp(); render(); return scrollTo(0, 0); }
      if (d.cmpbest) { cmp.rounds[cmp.idx].judged.best = d.cmpbest; await saveCmp(); return render(); }
      if (d.cmpgood) { const [m, v] = d.cmpgood.split(":"); cmp.rounds[cmp.idx].judged.good[m] = v === "1"; await saveCmp(); return render(); }
      if (d.action === "cmpreveal") { cmp.phase = "done"; await saveCmp(); render(); return scrollTo(0, 0); }
      if (d.cmpuse) {
        const sum = Cmp.summary(cmp.rounds);
        await commit([["cook.model", { model: d.cmpuse }], ["model.compared", { pick: sum.pick, chosen: d.cmpuse, list: sum.list, spentGbp: cmp.spentGbp }]], { undoText: "Recipe model set" });
        return;
      }
      if (d.cmpcook) { const [ri, m] = d.cmpcook.split(":"); session = { recipe: cmp.rounds[+ri].recipes[m].recipe, notes: [], gbp: null }; await saveSession(); location.hash = "#/recipe"; return; }
      if (d.action === "cmpreset") { cmp = null; await saveCmp(); return render(); }
    }
    // the Journal: cook again (works with the AI off)
    if (d.again) {
      const e = events.find(x => x.id === d.again && x.type === "recipe.saved");
      if (e) { session = { recipe: e.recipe, notes: [], gbp: null, fromJournal: true }; await saveSession(); location.hash = "#/recipe"; }
      return;
    }
    // cook
    if (d.opt) { cookOpts[d.opt] = !cookOpts[d.opt]; await saveOpts(); return render(); }
    if (d.cheap) { cookOpts.cheap = d.cheap; await saveOpts(); return render(); }
    if (d.people) { cookOpts.people = Math.max(1, Math.min(8, cookOpts.people + +d.people)); await saveOpts(); return render(); }
    if (d.nights) { cookOpts.nights = d.nights === "auto" ? "auto" : +d.nights; await saveOpts(); return render(); }
    if (d.idea) { session.picked = +d.idea; await saveSession(); return render(); }
    if (d.action === "makemeal") return makeMeal(false);
    if (d.action === "moreideas") return makeMeal(true);
    if (d.action === "writerecipe") return openCookCheck();
    if (cookCheck && b.closest(".sheet")) {
      if (d.cc) { const it = cookCheck.items.find(x => x.id === d.cc); it.gone = !it.gone; return sheet.update(V.cookCheckSheet(cookCheck)); }
      if (d.action === "cookchecked") {
        const gone = cookCheck.items.filter(i => i.gone); sheet.close();
        if (gone.length) await commit(gone.map(g => state.products.get(g.id).amount === "count" ? K.setCount(place, g.id, 0) : K.setLevel(place, g.id, "out")), { undoText: `Marked ${gone.length} as gone` });
        return writeRecipe(gone.map(g => g.name));
      }
    }
    if (d.model) return commit([["cook.model", { model: d.model }]], { undoText: "Recipe model changed" });
    if (d.cuisine) { const cur = new Set(C.cookPrefs(events).cuisines); cur.has(d.cuisine) ? cur.delete(d.cuisine) : cur.add(d.cuisine); if (!cur.size) return; return commit([["cuisines.set", { items: [...cur] }]], { undoText: "Cuisines changed" }); }
    // quick add
    if (d.qaLoc) { const [pid, loc] = d.qaLoc.split(":"); qaChoices.set(pid, { ...qaChoices.get(pid), location: loc }); paintQa(); return; }
    if (d.qaAmount) { const [pid, am] = d.qaAmount.split(":"); qaChoices.set(pid, { ...qaChoices.get(pid), amount: am }); paintQa(); return; }
    if (d.qaLevel) { const [pid, l] = d.qaLevel.split(":"); qaChoices.set(pid, { ...qaChoices.get(pid), level: l }); paintQa(); return; }
    if (d.qaEveryday) { const it = qaItems().find(x => x.product === d.qaEveryday); const cur = qaChoices.get(d.qaEveryday) || {}; qaChoices.set(d.qaEveryday, { ...cur, everyday: !(cur.everyday ?? it?.everyday) }); paintQa(); return; }
    if (d.qaAlways) { const it = qaItems().find(x => x.product === d.qaAlways); const cur = qaChoices.get(d.qaAlways) || {}; qaChoices.set(d.qaAlways, { ...cur, always: !(cur.always ?? it?.always) }); paintQa(); return; }
    if (d.sug) { const q = $("#qa"); const parts = q.value.split(","); parts[parts.length - 1] = (parts.length > 1 ? " " : "") + d.sug; q.value = parts.join(",") + ", "; q.focus(); paintQa(); scheduleTidy(); return; }
    if (d.action === "qasave") return saveQuickAdd();
    if (d.action === "quickadd") return openQuickAdd();
    // first run
    if (d.starter) { b.classList.toggle("on"); return; }
    if (d.action === "starters") {
      const names = [...app.querySelectorAll("[data-starter].on")].map(x => x.dataset.starter);
      const list = names.flatMap(n => [K.newProduct({ name: n, location: "cupboard", always: true }), K.addStock(K.DEFAULT_PLACE.id, K.productId(n))]);
      await commit([...list, ["setup.done", {}]], { undoText: `Added ${names.length} always-there items` });
      return;
    }
    if (d.action === "skipsetup") return commit([["setup.done", {}]]);
    // settings
    if (d.kit) { const on = new Set(state.kit); on.has(d.kit) ? on.delete(d.kit) : on.add(d.kit); return commit([["kit.set", { items: K.KIT.map(k => k[0]).filter(k => on.has(k)) }]], { undoText: "Kit list changed" }); }
    if (d.undoId) { const e2 = events.find(x => x.id === d.undoId); return commit([K.undo(d.undoId)], { undoText: `Undid: ${K.describe(e2, state)}` }); }
    if (b.id === "removekey") { apiKey = null; await store.setSecret("anthropicKey", null); toast.show("API key removed from this device"); return render(); }
    if (b.id === "connect") return syncer.connect();
    if (b.id === "syncnow") return syncer.syncNow();
    if (b.id === "disconnect") { await syncer.disconnect(); return render(); }
    if (b.id === "export") {
      const blob = new Blob([JSON.stringify(toArchive(events), null, 1)], { type: "application/json" });
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `cupboardcalc-export-${new Date().toISOString().slice(0, 10)}.json` });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  });

  // ---- forms and inputs ----
  app.addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.target;
    if (f.id === "qaform") return saveQuickAdd();
    if (f.id === "keyform") {
      const k = $("#apikey").value.trim();
      if (!/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(k)) { toast.show("That doesn't look like an Anthropic API key (it starts sk-ant-)."); return; }
      apiKey = k; await store.setSecret("anthropicKey", k); toast.show("API key saved on this device"); return render();
    }
    if (f.id === "cookedform") return workOutCooked();
    if (f.id === "usedform") return usedQuick(($("#usedtext")?.value || "").trim());
    if (f.id === "noteform") return readNote();
    if (f.id === "planform") return coachPlan();
    if (f.id === "chatform") { const id = decodeURIComponent(location.hash.split("/").slice(2).join("/")); const t = $("#chattext").value; $("#chattext").value = ""; return sendChat(id, t, mealContext(id)); }
    if (f.id === "askform" && run) { const t = $("#asktext").value; $("#asktext").value = ""; return sendChat(askThread(), t, { recipe: run.recipe, stepIndex: run.idx }); }
    if (f.id === "shopform") { const n = $("#shopadd").value.trim(); if (n) await commit([["shop.add", { name: n }]], { undoText: `${n} added` }); return; }
    if (f.id === "cuisineform") { const c = $("#newcuisine").value.trim(); if (c) { const cur = C.cookPrefs(events).cuisines; if (!cur.includes(c)) await commit([["cuisines.set", { items: [...cur, c] }]], { undoText: `Added ${c}` }); } return; }
    if (f.id === "placeform") { const n = $("#newplace").value.trim(); if (n) await commit([K.addPlace(n)], { undoText: `Added ${n}` }); return; }
    if (f.id === "editform") {
      const fd = new FormData(f), pid = f.dataset.pid;
      const changes = { name: String(fd.get("name")).trim() || pname(pid), amount: fd.get("amount"), pack: fd.get("pack") ? +fd.get("pack") : null, unit: String(fd.get("unit") || "").trim().toLowerCase() || null,
        freshDays: fd.get("freshDays") ? +fd.get("freshDays") : null, always: !!fd.get("always"), everyday: !!fd.get("everyday"), veg: fd.get("vegcheck") ? "check" : "yes" };
      await commit([K.editProduct(pid, changes)], { undoText: `Saved ${changes.name}` });
    }
  });
  app.addEventListener("input", e => {
    if (e.target.id === "qa") { paintQa(); scheduleTidy(); }
    if (e.target.id === "rqname" && pending?.answers) {
      const a = pending.answers[pending.idx], name = e.target.value;
      a.name = name; const ex = state.products.get(K.productId(name)); a.existing = ex ? ex.id : null;
      if (ex) { a.location = ex.location; a.counted = ex.amount === "count"; }
      savePending();
    }
    if (e.target.id === "plantext") { plan = { ...(plan || {}), text: e.target.value }; savePlan(); }
    if (e.target.id === "mealnote" && finishing) { finishing.note = e.target.value; saveFinishing(); }
    if (e.target.id === "cooktext") { cookOpts.text = e.target.value; saveOpts(); }
    if (e.target.id === "ksearch") { filter = e.target.value; renderKitchenList(); }
  });
  app.addEventListener("change", async e => {
    const t = e.target;
    if (t.dataset.shopdone && t.checked) { const item = U.shoppingList(state, events, place).find(i => i.key === t.dataset.shopdone); return commit([["shop.done", { key: t.dataset.shopdone }]], { undoText: `Ticked off: ${item?.name || "item"}` }); }
    if (t.id === "useby" && sheetFor?.kind === "item") { const p = state.products.get(sheetFor.pid); return commit([["stock.useby", { place, product: sheetFor.pid, date: t.value || null }]], { undoText: t.value ? `${p?.name}: use by ${new Date(t.value).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : "Use-by cleared" }); }
    if (t.id === "receiptfile" && t.files[0]) { const f = t.files[0]; t.value = ""; return scanReceipt(f); }
    if (t.id === "capgbp" && +t.value >= 1) { const v = Math.round(+t.value); if (v !== budget(events).cap) { await commit([["budget.set", { capGbp: v }]], { undoText: `AI cap set to £${v}` }); t.blur(); render(true); } return; }
    if (t.id === "place") { place = t.value; await store.setMeta("activePlace", place); render(false); }
    if (t.id === "aboutme") { const pr = C.cookPrefs(events); if (t.value.trim() !== pr.about) await commit([["cook.portion", { size: pr.portion, about: t.value.trim() }]], { undoText: "Saved" }); return; }
    if (t.id === "friendname" && t.value.trim() !== nbook().name) { await commit([["notebook.name", { name: t.value.trim() }]], { undoText: "Name saved" }); return; }
    if (t.id === "devname") { device = t.value.trim() || guessDevice(); await store.setMeta("deviceName", device); }
    if (t.dataset.placeName && t.value.trim() && t.value.trim() !== state.places.get(t.dataset.placeName)?.name) await commit([["place.rename", { target: t.dataset.placeName, name: t.value.trim() }]], { undoText: "Place renamed" });
    if (t.id === "restore" && t.files[0]) {
      try {
        const ar = readArchive(JSON.parse(await t.files[0].text()));
        const have = new Set(events.map(x => x.id));
        const missing = ar.events.filter(x => !have.has(x.id));
        await store.snapshot("before restore");
        await store.addEvents(missing);
        await reload(); syncer.changed();
        toast.show(`Restored ${missing.length} change${missing.length === 1 ? "" : "s"} from the file`);
      } catch (err) { toast.show(`Couldn't restore: ${err.message}`); }
      t.value = "";
    }
  });
  addEventListener("dragover", e => { if ([...(e.dataTransfer?.types || [])].includes("Files")) { e.preventDefault(); document.body.classList.add("dropping"); } });
  addEventListener("dragleave", e => { if (!e.relatedTarget) document.body.classList.remove("dropping"); });
  addEventListener("drop", e => { document.body.classList.remove("dropping"); const f = e.dataTransfer?.files?.[0]; if (f) { e.preventDefault(); scanReceipt(f); } });
  addEventListener("keydown", e => {
    if (route() !== "cooking" || !run || e.target.matches?.("input, textarea") || sheet.isOpen) return;
    if (e.key === " " || e.key === "ArrowRight") { e.preventDefault(); if (run.idx < run.recipe.steps.length - 1) cookAction(r => Run.next(r)); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); cookAction(Run.back); }
    else if (e.key === "Escape") location.hash = "#/cook";
  });
  addEventListener("keydown", e => { if ((e.metaKey || e.ctrlKey) && e.key === "k" && route() === "kitchen") { e.preventDefault(); $("#ksearch")?.focus(); } });

  addEventListener("hashchange", () => { if (route() !== "review") review = null; sheet.isOpen && sheet.close(); if (route() === "cooking") keepAwake(); else letSleep(); render(); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && route() === "cooking") { keepAwake(); render(false); } });
  syncer.onStatus(s => { paintSync(s); });
  setInterval(() => paintSync(syncer.status), 15e3);
  await syncer.start();
  await render();
  if (route() === "cooking") keepAwake();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
}

main().catch(e => { document.body.innerHTML = `<p style="padding:24px;font-family:system-ui">CupboardCalc could not start: ${esc(e.message)}</p>`; console.error(e); });
