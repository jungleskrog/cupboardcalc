# 15: Stage 2 plan: Receipts

> Status: **built and published** 2026-12-10 (v0.3.0). Waiting for the cook's first real receipt.

**Goal:** the cook photographs an Aldi receipt and the kitchen fills itself. Lines CupboardCalc has met before go straight in;
each new line asks one question, once, and the answer is remembered for good (the receipt dictionary). This is
also the first stage that spends money, so it brings the API key, the spending ledger and the £5 cap with it.

## 1. The API key and the cap

- **Settings › AI**: paste an Anthropic API key once per device. It's kept in the device's `secrets` store: never
  synced, never exported, never in git (docs/08). Shown only as "…last 4 characters".
- **Every call is costed**: the token usage Anthropic returns is priced from `app/js/prices.js` and stored as an
  `ai.usage` event. The ledger **is synced**, so the phone and the Mac count against the same £5.
- **The cap** (D7, D13): before a call, CupboardCalc estimates its cost; if the month's spend plus the estimate would pass the
  cap, the call isn't made and the notice explains when AI comes back (the 1st). At 80% a quiet notice appears.
  The cap is a synced setting (`budget.set`), changeable in Settings. Dollars are turned into pounds at a fixed
  0.80, which slightly overstates the spend in pounds (safe side).

## 2. Reading a receipt

1. *＋ Add* › **Scan a receipt** (phone: camera or photo library; Mac: choose a file or drop it on the window).
2. The photo is prepared on the device: scaled to at most 1000 px wide and, if it's long, cut into overlapping
   pieces about 1150 px tall, so the small print stays readable (Claude shrinks anything bigger).
3. One call to **Claude Haiku 5.5** (`claude-haiku-5-5`, effort low) with a structured-output schema returns
   the shop, date, total and each item line: the text as printed, quantity, weight, price, and a first guess
   (what it is, where it lives, counted or level, how many in a pack, food / not food / meat or fish).
   Estimated **about 0.2p a receipt**; the real figure is shown after each scan.
4. **Checks in code** (docs/04 §4 rule) before anything is shown: quantities and pack sizes kept to sane ranges,
   text trimmed, duplicates merged, anything malformed dropped with a note, never a crash.
5. **Matching**: each printed line is looked up in the receipt dictionary (`receipt.map` events, synced). Known →
   goes in. Unknown → a question, with Claude's guess picked and any existing product with that name offered.
   Meat or fish lines are skipped (D2).
6. **Review**: on the phone, question cards one at a time (mockup 2), then a summary; on the Mac, the whole receipt
   as a table with the questions in a side panel (mockup M2).
7. **Add to kitchen**: a safety copy, then events: new products, dictionary entries, stock for the active place,
   and a `receipt.scan` record (shop, date, total, cost). If the same receipt (date and total) was added before,
   CupboardCalc asks first.

An unfinished review survives closing the app (kept on the device), so a paid reading is never lost.

## 3. Without the AI

No key, no connection, or the cap reached: the receipt button explains why, and quick add works as before
(docs/10).

## 4. Tests

- Node: the schema-checking, merging and matching, the ledger and the cap, the photo maths.
- Browser: a whole scan with Anthropic's reply faked inside the test browser (no real call, no cost): questions,
  remembered answers on a second scan, stock added, the ledger and the cap notice.
- Live: the cook's first real Aldi receipt (≈0.2p), checked together.
