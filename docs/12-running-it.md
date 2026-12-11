# 12: Running it

> Status: **current** · 2026-12-09 (Stage 1a)

## Using CupboardCalc

The live app is **https://jungleskrog.github.io/cupboardcalc/**.

- **iPhone:** open that address in **Safari** → Share → **Add to Home Screen** → open CupboardCalc from the home screen.
- **Mac:** open it in **Chrome** → the install icon at the right of the address bar (or ⋮ → Cast, save and
  share → Install page as app) → CupboardCalc opens in its own window and appears in Launchpad.
- **Sync:** on each device, Settings → **Connect Google Drive**, using the same Google account on both.

Updates arrive by themselves: the app checks for a newer version whenever it opens online.

### AI (Stage 2)
- Create an API key at **console.anthropic.com** › API keys (and set a monthly limit there too).
- In CupboardCalc: Settings › **AI** › paste the key › Save. Do this **on each device**: the key never syncs.
- The month's spend shows in Settings › AI, shared by both devices; the cap (£5) can be changed there.

### Cooking (Stage 3)
- **Cook** tab › set what you want (all optional) › **Make me a meal** → three ideas (≈0.1p) › pick one › **Cook the first one** → the full recipe (≈0.3p on Haiku).
- The rotation picks the cuisine you've cooked least recently; typing a cuisine in *Anything else* overrides it.
- Settings › **Cooking**: the recipe model (Haiku, Sonnet, Opus) and the cuisines in the rotation.
- Every recipe is checked before you see it (vegetarian incl. rennet, only what you have, your kit, timings). If a check fails, CupboardCalc asks Claude once more, then tells you plainly.

- **Start cooking** on the recipe page opens the cooking screen: one step at a time, big and dark. *Next step* starts a step's timer when you move on (or tap *Start the timer now*). Timers ring once (keep the volume up); *+1 min* adds time. Cues ("Oven on now") appear when it's time; tap *Done*. On the Mac: space or → for next, ← back, click a step to jump, Esc to leave.
- **The notebook** (Settings › Open the notebook, or the Cook tab): her recipes kept whole; *Cook it* writes one up her way; *Remove from the notebook* deletes an entry and its moves (undo straight after if it was a mistake).
- **Going off?** Tap the item: *Use it soon*, or pick a use-by date.
- **Ask** (top right while cooking): a quick question about the step you're on, answered without leaving it. After finishing, your note opens a conversation; any Journal meal has *Talk about it*.
- **Where am I?** (under the strip at the top): minutes in, what the plan says you should be doing, what's cooking and what's next. *Pause* if you're interrupted; *Line the plan up with me* if you've drifted.
- The screen stays awake while cooking. If you leave, the Cook tab offers **Carry on cooking**, timers still right.

- **Finish** on the last step: stars and an optional note, then *What you used* (pre-filled: fix anything wrong), leftovers to the fridge or freezer, **Update the kitchen**. *Skip the kitchen* records the meal only.
- **Journal** tab: every meal with its rating and note; **Cook again** reopens a recipe with anything missing from today's kitchen marked. No AI needed.

- **Compare the models** (Settings › Cooking, once your kitchen's in): read the cost, *Run the comparison…*, *Yes, run it*. It takes a few minutes. Then for each of the five: mark A, B and C *good enough* or not and pick a *Best*; *Reveal*; *Use … for recipes*.

### Easy upkeep (Stage 4)
- **I cooked something…** (top of the Kitchen): type or dictate one line → *Work it out* → check the changes (✓ sure, ? guessed: fix it; tap a mark to leave a change out) → *Confirm*. Or *Tick it myself* with no AI.
- **Things to check** (yellow card, when there are any): *Still good*, *Going off* (shows **Use now** and leads recipes) or *Gone*.
- **Shopping list** (bottom of the Kitchen): fills itself from low and out items; add by hand; tick when bought. **Inspire me** suggests something unusual to try at Aldi. A recipe's *to buy* items can be added from the recipe page.

### The map (Stage 5)
- **Map** tab: *Ready to learn* (what recipes will teach next), then every idea by kind with dots for how far you've got. Tap one for its page: what it is, what it builds on and leads to, a template's slots with what your meals have put in them, your meals with it, and its cards (tap a question for the answer).
- Recipe pages link the lesson and each *Why?* to its map page.

- While cooking: some steps ask a question **before** showing the step (tap an answer or *Skip*); taste checkpoints ask **What changed?**. A note after a meal gets a short reply naming the idea behind it (in the Journal). In an item's sheet, **What is this?** writes a card on the ingredient.

- **Levels** (Map tab): New, Shown, Named, Yours, with what it takes to reach the next. Once an idea is Named, recipes write it short ("Make a soffritto"); *Show how* brings back the steps, but needing them on most recent meals drops it a level.

- **Review** (Map tab, optional): cards on ideas you've cooked. *Show answer*, then *Got it* or *Missed it*; right ones come back later each time, misses soon. A right answer counts towards *Named*.

- **Plan it yourself**: *I'll plan it* on the Cook tab, or *Plan my own…* on a map page. Write a rough plan, *Coach me*, adjust and coach again if you like, then *Write it up as a recipe* and cook it. A sound plan for a Named idea makes it **Yours**.

### The notebook (Stage 5)
- Settings › **Notebook**: her name (optional; shown as "…'s rule"), then **Add something she sent**: paste from your Notes app → *Read it* → keep the moves that are really hers → *Keep*. Her moves then turn up in recipes (on the steps that follow them) and on the map.

- **Quick add** takes details: "2 tins chickpeas, half a bag of spinach, frozen peas". Suggestions appear as you type (your own items first). A moment after you stop, AI tidies the line (spelling, matching what you have, amounts, places). Tick **Always have** on basics right there.

- **You don't need to log everything.** Use the **Used…** bar at the top of the Kitchen when you feel like it ("toast and 2 eggs"): sure changes go straight in (Undo if wrong), guesses ask. **Everyday** items (bread, milk, eggs…) estimate themselves. Before a recipe is written you're asked **Still got these?**, and **About to shop?** on the shopping list checks the everyday things. Herbs and spices are assumed (Settings › Cooking).

### Receipts (Stage 2)
- *＋ Add* › **Scan a receipt**: take a photo (or choose one). On the Mac you can also drop a photo onto the window.
- Lay the receipt flat, in good light, the whole length in the photo (long receipts are fine).
- Known lines go straight in. New ones ask once: what it is, where it lives, counted or level, vegetarian check.
  Bags and other non-food: *Not food: ignore always*. Meat and fish are skipped.
- *Add to kitchen*. Everything can be undone.

### The kitchen (Stage 1)
- **First run:** tick the always-there basics and tap *Add these*.
- **Adding:** *＋ Add*, type a line like `2 aubergines, feta, half a dozen eggs`, check the preview (new items: pick where they live, count or level, once), *Add*.
- **Changing:** tap an item for its sheet. On the phone, swipe a row left for *Low* / *−1* and *Out*. On the Mac, right-click. Every change shows *Undo* for 8 seconds; Settings › Recent changes can undo anything.
- **Always there:** basics sit as chips under the lists; tap one when it runs out.
- **Places:** add a second kitchen in Settings › Places, then switch with the pill at the top.

## Developing

```
npm run serve          # http://localhost:8732/ (the app from app/)
npm test               # logic tests (Node's test runner), no browser needed
npm run test:browser   # the real app in headless Chrome on a throwaway profile
npm run test:browser -- --shots <dir>   # plus screenshots (phone and Mac sizes)
```

- Tests must pass before every commit. GitHub Actions runs both suites on every push and publishes only if they pass.
- Never test against the cook's own browser profile or data (CLAUDE.md). The browser test always uses a fresh
  temporary profile.
- Publishing is automatic: a push to `main` deploys `app/` to GitHub Pages (about a minute).
