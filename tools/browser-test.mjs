// Headless Chrome tests over the DevTools protocol (adapted from Tsundoku Tracker). Runs the real app on a
// throwaway Chrome profile, so the cook's data is never touched. Usage: npm run test:browser [-- --shots <dir>]
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serve } from "./serve.mjs";

const args = process.argv.slice(2);
const SHOTS = args.includes("--shots") ? args[args.indexOf("--shots") + 1] : null;
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = 8739, DEBUG = 9339, BASE = `http://localhost:${PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const server = await serve(PORT);
const profile = mkdtempSync(join(tmpdir(), "cupboardcalc-test-"));
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${profile}`, "--no-first-run", "about:blank"], { stdio: "ignore" });

let ws, seq = 0; const pending = new Map(); const logs = [];
// Anthropic's API, faked inside the test browser: no real call, no cost.
const api = { calls: 0, headers: null, reply: null, queue: [], bodies: [] };
async function connect() {
  let url = null;
  for (let i = 0; i < 150 && !url; i++) {   // up to 30 s: GitHub's machines can be slow to start Chrome
    try { url = (await (await fetch(`http://127.0.0.1:${DEBUG}/json/list`)).json()).find(t => t.type === "page")?.webSocketDebuggerUrl; } catch {}
    if (!url) await sleep(200);
  }
  if (!url) throw new Error("Chrome did not start");
  ws = new WebSocket(url);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
    if (d.method === "Runtime.exceptionThrown") logs.push("EXCEPTION " + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
    if (d.method === "Fetch.requestPaused") {
      const { requestId, request } = d.params;
      const cors = [{ name: "access-control-allow-origin", value: "*" }, { name: "access-control-allow-headers", value: "*" }, { name: "access-control-allow-methods", value: "POST, OPTIONS" }];
      if (request.method === "OPTIONS") send("Fetch.fulfillRequest", { requestId, responseCode: 204, responseHeaders: cors });
      else { api.calls++; api.headers = request.headers; api.bodies.push(request.postData || ""); const body = api.queue.length ? api.queue.shift() : api.reply;
        send("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: [...cors, { name: "content-type", value: "application/json" }], body: Buffer.from(JSON.stringify(body)).toString("base64") }); }
    }
    if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") logs.push("console.error " + d.params.args.map(a => a.value ?? a.description).join(" ")); };
}
const send = (method, params = {}) => new Promise(r => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
async function evaluate(expr) {
  const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || "evaluate failed");
  return r.result?.result?.value;
}
async function until(expr, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await evaluate(expr).catch(() => false)) return true; await sleep(100); }
  const seen = await evaluate("location.hash + ' | ' + (document.querySelector('main')?.innerText || '').replace(/\\s+/g, ' ').slice(0, 160)").catch(e => "(page not readable: " + e.message + ")");
  throw new Error(`timed out waiting for: ${expr}\n     on screen: ${seen}`);
}
const click = sel => evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) throw new Error("not found: ${sel.replace(/"/g, "'")}"); el.click(); return true; })()`);
const passCookCheck = async () => { await sleep(400); await evaluate("(() => { const b = document.querySelector('.sheet.open [data-action=cookchecked]'); if (b) b.click(); return true; })()"); };
const size = (w, h, mobile) => send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile });
async function shot(name) { if (!SHOTS) return; const r = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(join(SHOTS, name + ".png"), Buffer.from(r.result.data, "base64")); }

let passed = 0, failed = 0;
async function check(name, fn) { try { await fn(); passed++; console.log("✔", name); } catch (e) { failed++; console.log("✖", name, "\n   ", e.message); } }

try {
  await connect();
  await send("Runtime.enable"); await send("Page.enable");
  if (process.env.THROTTLE) await send("Emulation.setCPUThrottlingRate", { rate: +process.env.THROTTLE });   // mimic a slow machine (CI)
  await size(390, 844, true);
  await send("Page.navigate", { url: `${BASE}/#/kitchen` });

  await check("the app starts on the Kitchen with the first-run setup", async () => {
    await until("document.querySelector('[data-action=starters]')");
  });
  await check("five tabs on the phone", async () => { const n = await evaluate("[...document.querySelectorAll('.tabbar a')].filter(a => getComputedStyle(a).display !== 'none').length"); if (n !== 5) throw new Error(`${n} tabs`); });
  await shot("1-phone-first-run");
  await check("always-there starters are added in one tap", async () => {
    await click("[data-action=starters]");
    await until("document.querySelectorAll('.chip[data-pid]').length === 14 && !document.querySelector('[data-action=starters]')");
  });
  await check("quick add: one line, a preview, new items placed once", async () => {
    await click("[data-action=quickadd]");
    await until("document.querySelector('#qa')");
    await evaluate("(() => { const q = document.querySelector('#qa'); q.value = '2 aubergines, feta, half a dozen eggs'; q.dispatchEvent(new Event('input', { bubbles: true })); return true; })()");
    await until("document.querySelectorAll('.qarow').length === 3");
    await sleep(300); await shot("2-phone-quick-add");
    await click("[data-qa-loc='p-aubergine:side']");
    await click("[data-action=qasave]");
    await until("document.querySelector('.item[data-pid=p-feta]') && document.querySelector('.item[data-pid=p-aubergine]')");
    const where = await evaluate("({ feta: document.querySelector('.item[data-pid=p-feta]').closest('.locsec').querySelector('h2').textContent, aub: document.querySelector('.item[data-pid=p-aubergine]').closest('.locsec').querySelector('h2').textContent, eggs: parseInt(document.querySelector('.item[data-pid=p-egg] .count').textContent) })");
    if (!/Fridge/.test(where.feta) || !/Side/.test(where.aub) || where.eggs !== 6) throw new Error(JSON.stringify(where));
  });
  await shot("3-phone-kitchen");
  await check("tab icons are drawn; quick add suggests names and understands places and amounts", async () => {
    if (await evaluate("document.querySelectorAll('.tabbar svg.tabicon').length") !== 5) throw new Error("tab icons missing");
    await click("[data-action=quickadd]"); await until("document.querySelector('#qa')");
    await evaluate("(() => { const q = document.querySelector('#qa'); q.value = 'frozen peas, 3 bananas, chi'; q.dispatchEvent(new Event('input', { bubbles: true })); return true; })()");
    await until("document.querySelector('[data-sug=Chickpeas]')");
    await click("[data-sug=Chickpeas]");
    await until("document.querySelector('#qa').value.includes('Chickpeas') && document.querySelectorAll('.qarow').length === 3");
    const t = await evaluate("document.querySelector('#qaprev').innerText");
    if (!/\+3 bananas/.test(t) || !/\+1 tin/.test(t)) throw new Error(t);
    if (!(await evaluate("!!document.querySelector(\"[data-qa-loc='p-pea:freezer'].on\")"))) throw new Error("frozen peas not in the freezer");
    await sleep(250); await shot("30-phone-quick-add-v2");
    await click(".sheet [data-close]");
  });
  await check("everything survives a reload", async () => {
    await send("Page.reload"); await until("document.querySelector('.item[data-pid=p-feta]') && document.querySelectorAll('.chip[data-pid]').length >= 10");
  });
  await check("the item sheet sets a level, and Undo puts it back", async () => {
    await click(".item[data-pid=p-feta]");
    await until("document.querySelector('.sheet.open [data-level=low]')");
    await sleep(300); await shot("4-phone-item-sheet");
    await click(".sheet [data-level=low]");
    await until("document.querySelector('.item[data-pid=p-feta] .lvl.low')");
    await click(".sheet [data-close]");
    await until("document.querySelector('#toast.show [data-undo]')");
    await click("#toast [data-undo]");
    await until("!document.querySelector('.item[data-pid=p-feta] .lvl.low')");
  });
  await check("a row's quick action (what a swipe shows) takes one off a count", async () => {
    await click(".item[data-pid=p-aubergine] [data-act=minus]");
    await until("parseInt(document.querySelector('.item[data-pid=p-aubergine] .count')?.textContent) === 1");
  });
  await check("an always-there item can be marked as run out", async () => {
    await click(".chip[data-pid=p-salt]");
    await until("document.querySelector('.sheet.open [data-level=out]')");
    await click(".sheet [data-level=out]"); await click(".sheet [data-close]");
    await until("document.querySelector('details.outs .item[data-pid=p-salt]')");
  });
  await check("a second place has its own, empty kitchen", async () => {
    await evaluate("location.hash = '#/settings'; true");
    await until("document.querySelector('#newplace')");
    await evaluate("document.querySelector('#newplace').value = 'Second kitchen'; document.querySelector('#placeform').requestSubmit(); true");
    await until("[...document.querySelectorAll('[data-place-name]')].length === 2");
    await evaluate("location.hash = '#/kitchen'; true");
    await until("document.querySelector('#place')?.options.length === 2");
    await evaluate("(() => { const s = document.querySelector('#place'); s.value = 'pl-second-kitchen'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()");
    await until("document.querySelector('main').innerText.includes('Nothing in this kitchen yet')");
    await evaluate("(() => { const s = document.querySelector('#place'); s.value = 'home'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()");
    await until("document.querySelector('.item[data-pid=p-feta]')");
  });
  await check("Settings lists recent changes with Undo, and the kit", async () => {
    await evaluate("location.hash = '#/settings'; true");
    await until("document.querySelectorAll('.hist [data-undo-id]').length > 3 && document.querySelector('[data-kit=fan-oven].on') && !document.querySelector('[data-kit=blender].on')");
    await shot("5-phone-settings");
  });
  // ---- Stage 2: receipts ----
  await send("Fetch.enable", { patterns: [{ urlPattern: "*api.anthropic.com*", requestStage: "Request" }] });
  const g = (o = {}) => ({ name: "Thing", kind: "food", location: "cupboard", counted: false, per_pack: 1, needs_veg_check: false, sure: true, ...o });
  const reading = { store: "ALDI", date: "2026-12-09", total: 23.41, unreadable: false, lines: [
    { printed: "FETA", qty: 1, weight_kg: null, price: 1.29, guess: g({ name: "Feta", location: "fridge" }) },
    { printed: "SPCY BEAN SPRL", qty: 2, weight_kg: null, price: 2.58, guess: g({ name: "Spicy bean burgers", location: "freezer", counted: true, per_pack: 4, sure: false }) },
    { printed: "BAG FOR LIFE", qty: 1, weight_kg: null, price: 0.5, guess: g({ name: "Bag", kind: "not_food" }) },
    { printed: "BEEF MINCE", qty: 1, weight_kg: null, price: 3.49, guess: g({ name: "Beef mince", kind: "meat_or_fish", location: "fridge" }) } ] };
  const answer = usage => ({ id: "msg_test", type: "message", role: "assistant", model: "claude-haiku-5-5", stop_reason: "end_turn",
    content: [{ type: "text", text: JSON.stringify(reading) }], usage });
  const scan = async () => {
    await evaluate("location.hash = '#/kitchen'; true"); await until("document.querySelector('[data-action=quickadd]')");
    await click("[data-action=quickadd]"); await until("document.querySelector('#receiptfile')");
    const doc = await send("DOM.getDocument", {});
    const q = await send("DOM.querySelector", { nodeId: doc.result.root.nodeId, selector: "#receiptfile" });
    await send("DOM.setFileInputFiles", { nodeId: q.result.nodeId, files: [new URL("../docs/design/mockups.png", import.meta.url).pathname] });
  };
  await check("without an API key, scanning says where to add one (and calls nothing)", async () => {
    api.reply = answer({ input_tokens: 13_000_000, output_tokens: 2000 });
    await scan();
    await until("document.querySelector('main').innerText.includes('Settings › AI')");
    if (api.calls) throw new Error("called the API without a key");
    await click("[data-rq-cancel]");
  });
  await check("an API key is saved on this device only", async () => {
    await evaluate("location.hash = '#/settings'; true"); await until("document.querySelector('#apikey')");
    const fakeKey = ["sk", "ant", "test" + "0".repeat(28)].join("-");   // made up; built in pieces so the commit hook's key check stays useful
    await evaluate(`document.querySelector('#apikey').value = '${fakeKey}'; document.querySelector('#keyform').requestSubmit(); true`);
    await until("document.querySelector('main').innerText.includes('…0000')");
  });
  await check("a receipt is read, new lines ask once, meat is skipped, the kitchen fills", async () => {
    await scan();
    await until("document.querySelector('.qcard')");
    const h = api.headers || {};
    if (h["anthropic-dangerous-direct-browser-access"] !== "true" || !h["x-api-key"]) throw new Error("headers: " + JSON.stringify(h));
    const text = await evaluate("document.querySelector('main').innerText");
    if (!/Question 1 of 3/.test(text) || !/skipped: not vegetarian/.test(text) || !/Already in your kitchen as/.test(text)) throw new Error(text.slice(0, 400));
    await sleep(200); await shot("8-phone-receipt-question");
    await click("[data-rq-next]"); await until("document.querySelector('.qcard') && document.querySelector('main').innerText.includes('Question 2 of 3')");
    await click("[data-rq-next]"); await until("document.querySelector('main').innerText.includes('Question 3 of 3')");
    if (!(await evaluate("!!document.querySelector('[data-rq-ignore].on')"))) throw new Error("the bag wasn't preset to ignore");
    await click("[data-rq-next]"); await until("document.querySelector('[data-rq-save]')");
    await click("[data-rq-save]");
    await until("parseInt(document.querySelector('.item[data-pid=p-spicy-bean-burger] .count')?.textContent) === 8");
    await until("!document.querySelector('.item[data-pid=p-beef-mince]')");
  });
  await check("the cost is in the shared ledger, and the cap stops the next call with a notice", async () => {
    await evaluate("location.hash = '#/settings'; true"); await until("document.querySelector('#capgbp')");
    const t = await evaluate("document.querySelector('main').innerText");
    if (!/This month: £1\.04/.test(t)) throw new Error(t.match(/This month[^\n]*/)?.[0]);
    await evaluate("(() => { const c = document.querySelector('#capgbp'); c.value = '1'; c.dispatchEvent(new Event('change', { bubbles: true })); return true; })()");
    await evaluate("location.hash = '#/kitchen'; true");
    await until("document.querySelector('#budgetnote')?.innerText.includes('AI paused until')");
    await shot("9-phone-capped");
    const before = api.calls; await scan();
    await until("document.querySelector('main').innerText.includes('paused until')");
    if (api.calls !== before) throw new Error("called the API over the cap");
    await click("[data-rq-cancel]");
    await evaluate("location.hash = '#/settings'; true"); await until("document.querySelector('#capgbp')");
    await evaluate("(() => { const c = document.querySelector('#capgbp'); c.value = '5'; c.dispatchEvent(new Event('change', { bubbles: true })); return true; })()");
    await until("document.querySelector('main').innerText.includes('of £5.00')");
  });
  await check("the second time, the same receipt asks nothing and warns it was already added", async () => {
    api.reply = answer({ input_tokens: 6000, output_tokens: 1500 });
    await scan();
    await until("document.querySelector('[data-rq-save]')");
    const t = await evaluate("document.querySelector('main').innerText");
    if (/Question/.test(t) || !/already added/.test(t)) throw new Error(t.slice(0, 300));
    await click("[data-rq-cancel]");
  });

  // ---- Stage 3a: make me a meal ----
  const msg = data => ({ id: "msg", type: "message", role: "assistant", model: "claude-haiku-5-5", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(data) }], usage: { input_tokens: 3000, output_tokens: 1500 } });
  const ideasReply = { ideas: [
    { title: "Feta and aubergine traybake", cuisine: "Greek", minutes: 30, nights: 1, one_line: "Roast aubergine, crumbled feta, oregano.", uses: ["p-aubergine", "p-feta"], to_buy: [], lesson_id: "principle.browning-is-flavour", lesson: "browning is flavour" },
    { title: "Chicken stir-fry", cuisine: "Chinese", minutes: 15, nights: 1, one_line: "x", uses: [], to_buy: [], lesson: "x" },
    { title: "Spicy bean burger bowls", cuisine: "Mexican", minutes: 20, nights: 1, one_line: "Burgers, eggs, a quick salsa.", uses: ["p-spicy-bean-burger", "p-egg"], to_buy: [], lesson: "acid lifts" } ] };
  const step = (id, text, minutes, kind, after, extra = {}) => ({ id, text, minutes, kind, after, timer: null, cue: null, why: null, map_id: null, taste: null, predict: null, ...extra });
  const recipe = meat => ({ title: "Feta and aubergine traybake", cuisine: "Greek", people: 1, nights: 1, total_minutes: 30,
    lesson: { name: "Browning is flavour", why: "Colour on the aubergine means taste.", map_id: "principle.browning-is-flavour" }, storage: null,
    map_ids: ["template.traybake", "technique.roasting-veg"], slots: [{ template: "template.traybake", slot: "Veg", with: "aubergine chunks" }, { template: "template.traybake", slot: "Finish", with: "feta and lemon" }],
    ingredients: [
      { product_id: "p-aubergine", name: "Aubergine", amount: "1", use: { count: 1, share: null }, to_buy: false },
      { product_id: "p-feta", name: "Feta", amount: "half a block", use: { count: null, share: "half" }, to_buy: false },
      { product_id: "p-olive-oil", name: "Olive oil", amount: "2 tbsp", use: { count: null, share: "a little" }, to_buy: false },
      ...(meat ? [{ product_id: null, name: "Bacon lardons", amount: "50 g", use: { count: null, share: null }, to_buy: true }] : []) ],
    steps: [
      step("s1", "Heat the oven to 200 °C fan.", 1, "active", [], { cue: { text: "Oven on now", lead_minutes: 0 } }),
      step("s2", "Cut the aubergine into chunks, toss with oil and salt.", 5, "active", [], { map_id: "principle.season-in-layers", predict: { question: "Why salt the aubergine now rather than at the end?", options: ["It seasons from within", "It stops it browning", "No reason"], answer: 0 } }),
      step("s3", "Roast until deep golden.", 22, "waiting", ["s1", "s2"], { why: "Browning is flavour.", map_id: "principle.browning-is-flavour", detail: ["Spread the chunks out on a tray, with gaps.", "Roast at 200 °C fan; turn them halfway."] }),
      step("s4", "Taste a piece, add a squeeze of lemon, taste again; crumble over the feta.", 2, "active", ["s3"], { friend: 1, map_id: "principle.acid-brightens", taste: { do: "Add lemon", notice: "It tastes brighter", options: ["Saltier", "Brighter, lighter", "Sweeter"], answer: 1 } }) ] });
  await check("the notebook: her name, a pasted note read into moves, non-vegetarian ones dropped, the cook keeps what's right", async () => {
    await evaluate("location.hash = '#/settings'; true"); await until("document.querySelector('#friendname')");
    await evaluate("(() => { const n = document.querySelector('#friendname'); n.value = 'Sam'; n.dispatchEvent(new Event('change', { bubbles: true })); return true; })()");
    await evaluate("location.hash = '#/notebook'; true");
    await click("[data-action=noteadd]"); await until("document.querySelector('#notetext')");
    api.queue = [msg({ title: "Her squash lasagna", recipe: { is_recipe: true, name: "Squash lasagna", serves: "4", ingredients: ["1 butternut squash", "250 g ricotta", "1 lemon", "lasagne sheets"], steps: ["Roast the squash until the edges catch.", "Mix ricotta with lemon zest.", "Layer and bake 40 min."] }, moves: [
      { kind: "swap", text: "Ricotta and lemon instead of béchamel.", applies_to: "lasagna", map_id: "template.lasagna" },
      { kind: "rule", text: "Always finish beans with something sharp.", applies_to: "beans", map_id: "principle.acid-brightens" },
      { kind: "rule", text: "A spoon of anchovy paste in the sauce.", applies_to: "sauce", map_id: null },
      { kind: "technique", text: "Roast the squash until the edges catch.", applies_to: "squash", map_id: "technique.roasting-veg" } ] })];
    await evaluate("document.querySelector('#notetext').value = 'pasted message text'; document.querySelector('#noteform').requestSubmit(); true");
    await until("document.querySelectorAll('[data-notekeep]').length === 3");
    await sleep(250); await shot("27-phone-notebook");
    await click("[data-notekeep='2']"); await click("[data-action=notesave]");
    await until("location.hash.startsWith('#/her/') && document.querySelector('main').textContent.includes('Her method') && document.querySelector('main').textContent.includes('Mix ricotta with lemon zest') && document.querySelector('main').textContent.includes('Moves taken from it')");
    const kept = await evaluate("[...document.querySelectorAll('main .friend')].map(x => x.parentElement.innerText).join(' | ')");
    if ((kept.match(/\|/g) || []).length !== 1) throw new Error("moves shown: " + kept);
    await evaluate("location.hash = '#/notebook'; true"); await until("document.querySelector('.notebooklist')?.innerText.includes('Squash lasagna')");
  });
  await check("the notebook: a tips-only entry can be removed, and its moves go with it", async () => {
    await click("[data-action=noteadd]"); await until("document.querySelector('#notetext')");
    api.queue = [msg({ title: "Quick tip", recipe: { is_recipe: false, name: "", serves: "", ingredients: [], steps: [] }, moves: [{ kind: "rule", text: "Salt the pasta water well.", applies_to: "pasta", map_id: null }] })];
    await evaluate("document.querySelector('#notetext').value = 'salt the water'; document.querySelector('#noteform').requestSubmit(); true");
    await until("document.querySelectorAll('[data-notekeep]').length === 1"); await click("[data-action=notesave]");
    await until("location.hash.startsWith('#/her/') && document.querySelector('[data-action=removeher]')");
    await click("[data-action=removeher]");
    await until("location.hash === '#/notebook' && !document.querySelector('main').innerText.includes('Quick tip') && document.querySelector('main').innerText.includes('Squash lasagna')");
  });
  await check("Make me a meal: three ideas, a non-vegetarian one dropped, the rotation in the request", async () => {
    api.queue = [msg(ideasReply)]; api.bodies = [];
    await evaluate("location.hash = '#/cook'; true");
    await until("document.querySelector('[data-action=makemeal]') && !document.querySelector('[data-action=makemeal]').disabled");
    await click("[data-opt=quick]");
    await click("[data-action=makemeal]");
    await until("document.querySelectorAll('.idea').length === 2");
    const sent = JSON.parse(api.bodies.at(-1)).messages[0].content[0].text;
    if (!/idea 1 Italian, idea 2 Spanish, idea 3 French/.test(sent) || !/p-feta \| Feta/.test(sent) || !/30 minutes or less/.test(sent)) throw new Error(sent.slice(0, 500));
    await shot("11-phone-ideas");
  });
  await check("the full recipe: a meat ingredient is caught, retried once with the reason, then shown", async () => {
    api.queue = [msg(recipe(true)), msg(recipe(false))]; api.bodies = [];
    await click("[data-idea='0']"); await click("[data-action=writerecipe]");
    await until("document.querySelector('.sheet.open') && document.querySelector('.sheet').innerText.includes('Still got these?')");
    await sleep(200); await shot("31-phone-cook-check");
    await click("[data-action=cookchecked]");
    await until("location.hash === '#/recipe' && document.querySelector('ol.steps')", 10000);
    if (api.bodies.length !== 2 || !/Not vegetarian: bacon/.test(JSON.parse(api.bodies[1]).messages[0].content[0].text)) throw new Error("no retry with the reason");
    const t = await evaluate("document.querySelector('main').innerText");
    if (!/Browning is flavour/.test(t) || !/Taste:/.test(t) || /Bacon/.test(t)) throw new Error(t.slice(0, 300));
    if (!/Sam's rule Always finish beans with something sharp/.test(t)) throw new Error("no 'Sam's rule' on the step");
    if (!/0\. \[swap, lasagna\] Ricotta and lemon/.test(JSON.parse(api.bodies[1]).messages[0].content[0].text)) throw new Error("her moves weren't sent");
    await sleep(200); await shot("12-phone-recipe");
  });
  await check("a recipe that fails twice is shown as an honest error, not used", async () => {
    api.queue = [msg(recipe(true)), msg(recipe(true))];
    await evaluate("location.hash = '#/cook'; true"); await until("document.querySelector('[data-action=writerecipe]')");
    await click("[data-action=writerecipe]"); await passCookCheck();
    await until("document.querySelector('.banner.bad')?.innerText.includes('Not vegetarian')", 10000);
  });

  // ---- Stage 3b: the cooking screen ----
  await check("Start cooking opens the dark cooking screen with the first cue", async () => {
    await evaluate("location.hash = '#/recipe'; true"); await until("document.querySelector('[data-action=startcook]')");
    await click("[data-action=startcook]");
    await until("location.hash === '#/cooking' && document.querySelector('.stepbig')");
    const t = await evaluate("document.querySelector('main').innerText");
    if (!/Step 1 of 4/.test(t) || !/Oven on now/.test(t)) throw new Error(t.slice(0, 300));
    const bg = await evaluate("getComputedStyle(document.body).backgroundColor");
    if (bg !== "rgb(18, 21, 18)") throw new Error("not dark: " + bg);
    if (await evaluate("getComputedStyle(document.querySelector('.tabbar')).display") !== "none") throw new Error("tab bar showing");
    await click("[data-cuedone]"); await until("!document.querySelector('.cue')");
    await until("(t => t.includes('0 min in') && t.includes('The plan says'))(document.querySelector('.whereami').textContent)");
    await click("[data-action=pausecook]"); await until("document.querySelector('.whereami').textContent.includes('paused')");
    await click("[data-action=resumecook]"); await until("!document.querySelector('.whereami').textContent.includes('paused')");
  });
  await check("predict first: the step stays hidden until answered, then says right or not", async () => {
    await click("[data-action=stepnext]");
    await until("document.querySelector('.predict') && !document.querySelector('.stepbig')");
    await sleep(200); await shot("25-phone-predict");
    await click("[data-pans='0']");
    await until("document.querySelector('.stepbig') && document.querySelector('.cooking .ok')?.textContent.includes('Yes')");
  });
  await check("moving on from the roast starts its timer, which counts down", async () => {
    await click("[data-action=stepnext]");
    await until("document.querySelector('[data-action=starttimer]')");
    await click("[data-action=hint]"); await until("document.querySelector('ol.howlist')?.innerText.includes('turn them halfway')");
    await click("[data-action=stepnext]");
    await until("document.querySelector('.ctimer b')");
    const a = await evaluate("document.querySelector('.ctimer b').textContent"); await sleep(2100);
    const b = await evaluate("document.querySelector('.ctimer b').textContent");
    if (!/^2[12]:\d\d$/.test(a) || a === b) throw new Error(`${a} → ${b}`);
    await sleep(200); await shot("14-phone-cooking");
  });
  await check("the taste question: a wrong answer shows what most people notice", async () => {
    await until("document.querySelector('.tastehead')");
    if (!(await evaluate("document.querySelector('.banner.waitfor')?.innerText.includes('Wait for')"))) throw new Error("no 'wait for the roast' note");
    await click("[data-tans='0']");
    await until("document.querySelector('.taste .miss')?.textContent.includes('Brighter, lighter')");
  });
  await check("Ask while cooking: a quick question answered in a sheet, without leaving the step", async () => {
    api.queue = [msg({ reply: "Leave it another minute: it'll release once the crust forms.", map_id: "technique.searing" })];
    await click("[data-action=askcook]"); await until("document.querySelector('#asktext')");
    await evaluate("document.querySelector('#asktext').value = 'It is sticking, what now?'; document.querySelector('#askform').requestSubmit(); true");
    await until("document.querySelector('.sheet').innerText.includes('release once the crust forms')");
    await click(".sheet [data-close]");
    if (!(await evaluate("location.hash === '#/cooking'"))) throw new Error("left the cooking screen");
  });
  await check("leaving keeps the meal: Cook offers to carry on, at the same step", async () => {
    await click("[data-action=leavecook]");
    await until("document.querySelector('.banner.resume')");
    await click(".banner.resume");
    await until("document.querySelector('main').innerText.includes('Step 4 of 4') && document.querySelector('.ctimer')");
  });

  // ---- 3d: comparing recipe models ----
  const cmpRecipe = (nights, meat = false) => ({ title: "Feta and egg shakshuka", cuisine: "Levantine", people: 1, nights, total_minutes: 25,
    lesson: { name: "Season in layers", why: "Salt early and late.", map_id: "principle.season-in-layers" }, map_ids: [], slots: [], storage: nights > 1 ? { where: "fridge", days: 2, reheat: "Warm through gently." } : null,
    ingredients: [
      { product_id: "p-egg", name: "Eggs", amount: "2", use: { count: 2, share: null }, to_buy: false },
      { product_id: "p-feta", name: "Feta", amount: "a little", use: { count: null, share: "a little" }, to_buy: false },
      { product_id: "p-rice", name: "Rice", amount: "75 g", use: { count: null, share: "a little" }, to_buy: false },
      ...(meat ? [{ product_id: null, name: "Chorizo", amount: "50 g", use: { count: null, share: null }, to_buy: true }] : []) ],
    steps: [
      step("s1", "Simmer the rice in a saucepan.", 15, "waiting", []),
      step("s2", "Crack the eggs into a frying pan on a medium flame.", 6, "active", []),
      step("s3", "Taste, add salt, taste again; crumble over the feta.", 2, "active", ["s1", "s2"], { taste: { do: "Add a pinch of salt", notice: "Flavours open up" } }) ] });
  await check("compare: nothing runs without a yes, the cost is shown first", async () => {
    await evaluate("location.hash = '#/kitchen'; true"); await until("document.querySelector('[data-action=quickadd]')");
    await click("[data-action=quickadd]"); await until("document.querySelector('#qa')");
    await evaluate("(() => { const q = document.querySelector('#qa'); q.value = 'rice, red lentils, tofu'; q.dispatchEvent(new Event('input', { bubbles: true })); return true; })()");
    await until("document.querySelectorAll('.qarow').length === 3"); await click("[data-action=qasave]");
    await until("document.querySelector('.item[data-pid=p-rice]')");
    const before = api.calls;
    await evaluate("location.hash = '#/compare'; true"); await until("document.querySelector('[data-action=cmpask]')");
    const t = await evaluate("document.querySelector('main').innerText");
    if (!/typically/.test(t) || !/at most £1\.57/.test(t)) throw new Error(t.slice(0, 300));
    await click("[data-action=cmpask]"); await until("document.querySelector('[data-action=cmprun]')");
    if (api.calls !== before) throw new Error("called before the yes");
  });
  await check("compare: 5 ideas + 15 recipes; a recipe failing checks twice is marked, the rest judged blind", async () => {
    const R = (d) => msg(d);
    api.queue = [R(ideasReply), R(cmpRecipe(1, true)), R(cmpRecipe(1, true)), R(cmpRecipe(1)), R(cmpRecipe(1)),
      R(ideasReply), R(cmpRecipe(1)), R(cmpRecipe(1)), R(cmpRecipe(1)),
      R(ideasReply), R(cmpRecipe(1)), R(cmpRecipe(1)), R(cmpRecipe(1)),
      R(ideasReply), R(cmpRecipe(2)), R(cmpRecipe(2)), R(cmpRecipe(2)),
      R(ideasReply), R(cmpRecipe(1)), R(cmpRecipe(1)), R(cmpRecipe(1))];
    await click("[data-action=cmprun]");
    await until("document.querySelector('.cmpgrid')", 30000);
    if (api.queue.length) throw new Error(`${api.queue.length} replies unused`);
    const failed = await evaluate("document.querySelectorAll('.cmpcard .miss').length");
    if (failed !== 1) throw new Error(`${failed} failed cards in round 1`);
    await sleep(200); await shot("18-mac-compare");
    for (let i = 0; i < 5; i++) {
      await evaluate("[...document.querySelectorAll('[data-cmpgood$=\":1\"]')].forEach(b => b.click()); true");
      await until("document.querySelectorAll('[data-cmpgood$=\":1\"].on').length === document.querySelectorAll('[data-cmpgood$=\":1\"]').length");
      await click("[data-cmpbest]");
      if (i < 4) { await click(`[data-cmpgo='${i + 1}']`); await until(`document.querySelector("[data-cmpgo='${i + 1}'].on")`); }
    }
    await until("document.querySelector('[data-action=cmpreveal]')");
    await click("[data-action=cmpreveal]");
    await until("document.querySelector('[data-cmpuse]')");
    const t = await evaluate("document.querySelector('main').innerText");
    if (!/Suggestion: Haiku 5\.5/.test(t) || !/4 of 5/.test(t)) throw new Error(t.slice(0, 500));
    await shot("19-mac-reveal");
    await click("[data-cmpuse='claude-haiku-5-5']");
    await evaluate("location.hash = '#/settings'; true");
    await until("document.querySelector('[data-model=claude-haiku-5-5].on')");
  });

  // ---- Stage 4: easy upkeep ----
  const openKitchen = async () => { await evaluate("location.hash = '#/kitchen'; true"); await until("document.querySelector('#klist .cols4')"); };
  await check("I cooked… with AI: a one-line note becomes checked stock changes (✓ sure, ? guessed) and a Journal entry", async () => {
    await openKitchen();
    api.queue = [msg({ title: "Egg fried rice", cuisine: "Chinese", changes: [{ product_id: "p-egg", count: 2, level: null, sure: true }, { product_id: "p-rice", count: null, level: "low", sure: false }, { product_id: "p-ghost", count: 1, level: null, sure: true }] })];
    await click("[data-action=icooked]"); await until("document.querySelector('#cookedtext')");
    await evaluate("document.querySelector('#cookedtext').value = 'egg fried rice with 4 eggs'; document.querySelector('#cookedform').requestSubmit(); true");
    await until("document.querySelectorAll('.sheet .okbox').length === 2");
    const marks = await evaluate("[...document.querySelectorAll('.sheet .okbox')].map(b => b.textContent).join('')");
    if (marks !== "✓?") throw new Error(marks);
    await sleep(250); await shot("20-phone-i-cooked");
    await click("[data-action=cookedsave]");
    await until("parseInt(document.querySelector('.item[data-pid=p-egg] .count')?.textContent) === 2 && document.querySelector('.cols4 .item[data-pid=p-rice] .lvl.low')");
    await evaluate("location.hash = '#/journal'; true"); await until("document.querySelector('main').innerText.includes('Cooked without CupboardCalc')");
  });
  await check("I cooked… by hand (no AI): tick it myself, name it, confirm", async () => {
    const before = api.calls;
    await openKitchen(); await click("[data-action=icooked]"); await until("document.querySelector('[data-action=cookedhand]')");
    await click("[data-action=cookedhand]"); await until("document.querySelector('#cookedtitle')");
    await evaluate("document.querySelector('#cookedtitle').value = 'Cheese toastie'; true");
    await click("[data-cr='p-tofu:-1']"); await click("[data-action=cookedsave]");
    await until("document.querySelector('details.outs .item[data-pid=p-tofu]')");
    if (api.calls !== before) throw new Error("called the API");
  });
  await check("fridge check: past its usual life it asks; Still good stops asking; Going off marks Use now", async () => {
    await click("[data-action=quickadd]"); await until("document.querySelector('#qa')");
    await evaluate("(() => { const q = document.querySelector('#qa'); q.value = 'coriander, spinach'; q.dispatchEvent(new Event('input', { bubbles: true })); return true; })()");
    await until("document.querySelectorAll('.qarow').length === 2"); await click("[data-action=qasave]");
    await until("document.querySelector('.item[data-pid=p-coriander]')");
    await evaluate("window.__realNow = window.__realNow || Date.now; Date.now = () => window.__realNow() + 10 * 864e5; location.hash = '#/journal'; true");
    await openKitchen();
    await until("/\\d things to check/.test(document.querySelector('[data-action=fridgecheck]')?.innerText || '') && document.querySelector('[data-action=fridgecheck]').innerText.includes('Coriander')");
    await shot("21-phone-fridge-check");
    await click("[data-action=fridgecheck]"); await until("document.querySelector(\"[data-fc='p-coriander:still']\")");
    await click("[data-fc='p-coriander:still']"); await until("!document.querySelector(\"[data-fc='p-coriander:still']\")");
    await click("[data-fc='p-spinach:now']"); await until("!document.querySelector(\"[data-fc='p-spinach:now']\")");
    await evaluate("[...document.querySelectorAll('.sheet [data-fc$=\":still\"]')].forEach(b => b.click()); true");
    await until("document.querySelector('.sheet').innerText.includes('All checked')");
    await click(".sheet [data-close]");
    await until("!document.querySelector('[data-action=fridgecheck]') && document.querySelector('.cols4 .item[data-pid=p-spinach] .usenow')");
    await evaluate("Date.now = window.__realNow; true");
  });
  await check("the Used bar: sure changes go straight in with Undo; only the guessed one asks; nothing is logged as a meal", async () => {
    await openKitchen();
    const meals = await evaluate("document.querySelectorAll('.meal').length");
    api.queue = [msg({ title: "Breakfast", cuisine: null, changes: [{ product_id: "p-spicy-bean-burger", count: 7, level: null, sure: true }, { product_id: "p-feta", count: null, level: "some", sure: false }] })];
    await evaluate("document.querySelector('#usedtext').value = 'an egg on toast with some feta'; document.querySelector('#usedform').requestSubmit(); true");
    await until("parseInt(document.querySelector('.item[data-pid=p-spicy-bean-burger] .count')?.textContent) === 7 && document.querySelector('#toast.show')?.innerText.includes('Used: Spicy bean burgers')");
    await until("document.querySelector('.sheet.open') && document.querySelector('.sheet').innerText.includes('Not sure about these')");
    await sleep(200); await shot("32-phone-used");
    await click("[data-action=cookedsave]");
    await until("document.querySelector('.cols4 .item[data-pid=p-feta] .lvl[aria-label=some]')");
  });
  await check("before shopping: a quick check of the everyday things and anything low", async () => {
    await click("[data-action=shopcheck]"); await until("document.querySelector('.sheet.open') && document.querySelector('.sheet').innerText.includes('Before you shop')");
    await click("[data-sc='p-rice:some']");
    await until("document.querySelector(\"[data-sc='p-rice:some'].on\")");
    await click(".sheet [data-close]");
    await until("document.querySelector('.cols4 .item[data-pid=p-rice] .lvl[aria-label=some]')");
    await evaluate("location.hash = '#/settings'; true"); await until("document.querySelector('[data-spices].on') && document.querySelector('[data-portion=hearty].on')");
    await click("[data-portion=big]"); await until("document.querySelector('[data-portion=big].on')");
  });
  await check("shopping list: out items appear by themselves, add by hand, tick off; Inspire me adds something new", async () => {
    await openKitchen();
    await until("[...document.querySelectorAll('.shop .shopitem')].some(r => r.innerText.includes('Tofu'))");
    await evaluate("document.querySelector('#shopadd').value = 'Sumac'; document.querySelector('#shopform').requestSubmit(); true");
    await until("[...document.querySelectorAll('.shop .shopitem')].some(r => r.innerText.includes('Sumac'))");
    await evaluate("(() => { const b = [...document.querySelectorAll('.shop .shopitem')].find(r => r.innerText.includes('Tofu')).querySelector('input'); b.checked = true; b.dispatchEvent(new Event('change', { bubbles: true })); return true; })()");
    await until("![...document.querySelectorAll('.shop .shopitem')].some(r => r.innerText.includes('Tofu'))");
    api.queue = [msg({ ideas: [{ ingredient: "Black garlic", why: "Sweet, deep umami.", meals: ["Black garlic egg fried rice", "Mushroom and black garlic toast"] }, { ingredient: "Anchovies", why: "x", meals: ["y"] }] })];
    await click("[data-action=inspire]"); await until("document.querySelector('[data-inspireadd]')");
    if (await evaluate("document.querySelectorAll('[data-inspireadd]').length") !== 1) throw new Error("the non-vegetarian suggestion wasn't dropped");
    await shot("22-phone-shopping");
    await click("[data-inspireadd]");
    await until("[...document.querySelectorAll('.shop .shopitem')].some(r => r.innerText.includes('Black garlic'))");
  });

  await check("an ingredient card is written on request, kept, and anything not vegetarian is left out", async () => {
    await evaluate("location.hash = '#/kitchen'; true"); await until("document.querySelector('.item[data-pid=p-feta]')");
    await click(".item[data-pid=p-feta]"); await until("document.querySelector('[data-action=ingcard]')");
    api.queue = [msg({ what: "A salty, crumbly brined cheese.", goes_with: ["watermelon", "olives", "anchovies", "oregano"], cuisines: ["Greek"], how: "Crumble at the end.", veg_note: "Most feta is made with animal rennet: check the label." })];
    await click("[data-action=ingcard]");
    await until("document.querySelector('.ingcard')?.innerText.includes('watermelon, olives, oregano')");
    await sleep(250); await shot("26-phone-card");
    await click(".sheet [data-close]");
  });
  await check("use-by: set a date on an item, it shows days left and joins Going off soon", async () => {
    await click(".item[data-pid=p-feta]"); await until("document.querySelector('#useby')");
    const d = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
    await evaluate(`(() => { const i = document.querySelector('#useby'); i.value = '${d}'; i.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await until("document.querySelector('.sheet').textContent.includes('days left') && document.querySelector('[data-useby-clear]')");
    await click(".sheet [data-close]");
    await until("document.querySelector('.goingoff')?.textContent.includes('Feta')");
  });

  await check("only CupboardCalc's own storage exists on the shared origin", async () => {
    const dbs = await evaluate("indexedDB.databases().then(d => d.map(x => x.name))");
    if (!dbs.length || dbs.some(n => !/^cupboardcalc/.test(n))) throw new Error(JSON.stringify(dbs));
    await until("caches.keys().then(k => k.length > 0)", 6000);
    const keys = await evaluate("caches.keys()");
    if (keys.some(k => !k.startsWith("cupboardcalc-"))) throw new Error(JSON.stringify(keys));
  });
  await size(1280, 800, false);
  await evaluate("location.hash = '#/kitchen'; true");
  await check("the Mac window: sidebar, four columns side by side, search", async () => {
    await until("getComputedStyle(document.querySelector('.side')).display === 'flex' && getComputedStyle(document.querySelector('.tabbar')).display === 'none'");
    await until("getComputedStyle(document.querySelector('.cols4')).display === 'grid'");
    await evaluate("(() => { const q = document.querySelector('#ksearch'); q.value = 'fet'; q.dispatchEvent(new Event('input', { bubbles: true })); return true; })()");
    await until("document.querySelectorAll('.cols4 .item[data-pid]').length === 1");
    await evaluate("(() => { const q = document.querySelector('#ksearch'); q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); return true; })()");
  });
  await shot("6-mac-kitchen");
  await evaluate("location.hash = '#/cook'; true"); await until("document.querySelector('.cookgrid')"); await sleep(200); await shot("13-mac-cook");
  await check("the Mac cooking screen: the steps list, a click to jump, keys to move, then Finish", async () => {
    await evaluate("location.hash = '#/cooking'; true"); await until("document.querySelector('.csteps')");
    if (await evaluate("getComputedStyle(document.querySelector('.csteps')).display") === "none") throw new Error("no steps list");
    await sleep(200); await shot("15-mac-cooking");
    await evaluate("document.querySelector('li[data-goto=\"1\"]').click(); true");
    await until("document.querySelector('main').innerText.includes('Step 2 of 4')");
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: " ", code: "Space", windowsVirtualKeyCode: 32 });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: " ", code: "Space", windowsVirtualKeyCode: 32 });
    await until("document.querySelector('main').innerText.includes('Step 3 of 4')");
    await evaluate("document.querySelector('li[data-goto=\"3\"]').click(); true");
    await until("document.querySelector('[data-action=finishcook]')");
    await click("[data-action=finishcook]");
    await until("location.hash === '#/finish' && document.querySelector('.used')");
    await evaluate("location.hash = '#/cook'; true"); await until("document.querySelector('.cookgrid')");
    if (await evaluate("!!document.querySelector('.banner.resume')")) throw new Error("still offering to carry on");
    await evaluate("location.hash = '#/finish'; true");
  });
  await check("finishing: what was used is pre-filled, a rating and a note, then the kitchen updates", async () => {
    await until("document.querySelector('.used')");
    const t = await evaluate("document.querySelector('main').innerText");
    if (!/Aubergine/.test(t) || !/Feta/.test(t) || /Olive oil/.test(t)) throw new Error(t.slice(0, 400));
    await sleep(200); await shot("16-mac-finish");
    await click("[data-star='4']");
    await evaluate("(() => { const n = document.querySelector('#mealnote'); n.value = 'More lemon next time'; n.dispatchEvent(new Event('input', { bubbles: true })); return true; })()");
    await click("[data-flevel='p-feta:low']");
    await until("document.querySelector(\"[data-flevel='p-feta:low']\")?.classList.contains('on')");
    api.queue = [msg({ reply: "Richness wants acid: more lemon at the end lifts it.", map_id: "principle.acid-brightens" })];
    await click("[data-action=finishsave]");
    await until("location.hash.startsWith('#/chat/') && document.querySelector('.chat').innerText.includes('Richness wants acid')");
    api.queue = [msg({ reply: "Then it was turned before the crust formed: wait until it lets go by itself.", map_id: "technique.searing" })];
    await evaluate("document.querySelector('#chattext').value = 'The tofu stuck when I turned it, what did I do wrong?'; document.querySelector('#chatform').requestSubmit(); true");
    await until("document.querySelectorAll('.bubble.cook').length === 1 && document.querySelector('.chat').innerText.includes('wait until it lets go')");
    await sleep(200); await shot("33-mac-chat");
    await evaluate("location.hash = '#/journal'; true");
    await until("document.querySelector('main').innerText.includes('★★★★☆') && document.querySelector('main').innerText.includes('Richness wants acid') && document.querySelector('a[href^=\\'#/chat/\\']')");
    const j = await evaluate("document.querySelector('main').innerText");
    if (!/Feta and aubergine traybake/.test(j) || !/★★★★☆/.test(j) || !/More lemon next time/.test(j)) throw new Error(j.slice(0, 300));
    await evaluate("location.hash = '#/kitchen'; true");
    await until("!!document.querySelector('.cols4 .item[data-pid=p-feta]')");
    const k = await evaluate("({ feta: document.querySelector('.cols4 .item[data-pid=p-feta] .lvl')?.getAttribute('aria-label'), aubOut: !!document.querySelector('details.outs .item[data-pid=p-aubergine]') })");
    if (k.feta !== "low" || !k.aubOut) throw new Error(JSON.stringify(k));
  });
  await check("the Map: ideas by kind, Ready to learn, and an idea page with your meal and its slot fillings", async () => {
    await evaluate("location.hash = '#/map'; true"); await until("document.querySelector('.mapgrid') && document.querySelector('main').textContent.includes('Ready to learn')");
    const t = await evaluate("document.querySelector('main').innerText");
    if (!/ideas met so far/.test(t) || !/templates/i.test(t)) throw new Error(t.slice(0, 300));
    await shot("23-mac-map");
    await evaluate("location.hash = '#/map/template.traybake'; true");
    await until("document.querySelector('main').innerText.includes('aubergine chunks') && document.querySelector('main').innerText.includes('Feta and aubergine traybake')");
    await shot("24-mac-map-entry");
    await evaluate("location.hash = '#/map/principle.browning-is-flavour'; true");
    await until("(t => t.includes('Shown · cooked 1 time') && t.includes('to reach Named'))(document.querySelector('main').textContent.replace(/\\s+/g, ' '))");
  });
  await check("plan it yourself: from a map page, coached (sound, which counts towards Yours), then written up as a recipe", async () => {
    await evaluate("location.hash = '#/map/template.traybake'; true"); await until("document.querySelector('.planbtn')");
    await click(".planbtn"); await until("document.querySelector('#plantext') && document.querySelector('main').textContent.includes('Think in its slots')");
    api.queue = [msg({ title: "Halloumi and squash traybake", good: ["Roasting the squash first gives it colour."], missing: ["Something sharp to finish: lemon or pickled onion."],
      uses: ["template.traybake", "technique.roasting-veg"], question: "What will give it crunch?", sound: true, sound_for: ["template.traybake"] }), msg(cmpRecipe(1))];
    await evaluate("document.querySelector('#plantext').value = 'squash and halloumi traybake, roast the squash first, lemon to finish'; document.querySelector('#planform').requestSubmit(); true");
    await until("document.querySelector('.coach') && document.querySelector('main').textContent.includes('A sound plan')");
    await sleep(200); await shot("29-mac-plan");
    await click("[data-action=planwrite]");
    await until("location.hash === '#/recipe' && document.querySelector('ol.steps')", 10000);
    await evaluate("location.hash = '#/settings'; true"); await until("document.querySelector('main').textContent.includes('coached as sound')");
  });
  await check("Review: cards only for cooked ideas; show the answer, mark it, and the summary counts it", async () => {
    await evaluate("location.hash = '#/map'; true"); await until("document.querySelector('a[href=\\'#/review\\']')");
    await click("a[href='#/review']"); await until("document.querySelector('[data-action=reveal]')");
    const idea = await evaluate("document.querySelector('.rsum').textContent");
    if (!/Browning is flavour|Season in layers|Acid brightens|Traybake|Roasting vegetables/.test(idea)) throw new Error("a card from an idea not cooked: " + idea);
    await click("[data-action=reveal]"); await until("document.querySelector('.reviewcard .a')");
    await sleep(200); await shot("28-mac-review");
    await click("[data-review='1']");
    await until("document.querySelector('main').textContent.includes('Card 2 of') || document.querySelector('main').textContent.includes('1 of 1 right')");
  });
  await check("cook again from the Journal: no AI call, today's gaps marked, cooking starts", async () => {
    const before = api.calls;
    await evaluate("location.hash = '#/journal'; true"); await until("document.querySelector('[data-again]')");
    await click("[data-again]");
    await until("location.hash === '#/recipe' && document.querySelector('.miss')");
    await sleep(200); await shot("17-mac-cook-again");
    await click("[data-action=startcook]"); await until("location.hash === '#/cooking'");
    if (api.calls !== before) throw new Error("cook again called the API");
    await click("[data-action=leavecook]");
  });
  await check("the Mac shows a receipt as a table with the questions beside it", async () => {
    await scan(); await until("document.querySelector('.rtable')");
    const grid = await evaluate("getComputedStyle(document.querySelector('.rgrid')).display");
    if (grid !== "grid") throw new Error(grid);
    await sleep(200); await shot("10-mac-receipt");
    await click("[data-rq-cancel]");
  });
  await check("right-click opens an item on the Mac", async () => {
    await evaluate("location.hash = '#/kitchen'; true"); await until("document.querySelector('.item[data-pid=p-egg]')");
    await evaluate("document.querySelector('.item[data-pid=p-egg]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })); true");
    await until("document.querySelector('.sheet.open [data-count]')"); await sleep(250); await shot("7-mac-item");
  });
  await check("no errors in the console", async () => { if (logs.length) throw new Error(logs.join("\n    ")); });
} finally {
  ws?.close(); chrome.kill(); server.close();
  await sleep(300); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
