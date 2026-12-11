# 03: Kitchen stock

> Status: **draft for the cook** · 2026-12-08. Built in Stages 1, 2 and 4.

Stock is kept roughly on purpose, because precise tracking is what makes people abandon apps like this
(D4). Every item has a level or a count, a place and a location, and CupboardCalc asks only about the items it
is genuinely unsure of. **The design target is that no upkeep step takes more than about 20 seconds.**

## 1. What is stored

### Products (the cook's catalogue, learned over time)

A product is a kind of thing the cook buys: "Aldi spicy bean burgers, 4-pack". Each product records:

| Field | Example | Notes |
|---|---|---|
| name | Spicy bean burgers | The cook's own words |
| location | freezer | Where it usually lives |
| amount type | count (4) or level | Counts for countable things (eggs, tins, wraps, burgers); levels for everything else |
| pack size | 4 | What one purchase adds |
| fresh life | 7 days / none | Default days until it's probably gone; none for tins and dried goods |
| always-there | false | True for salt, oil, pepper, dried spices, stock cubes and similar |
| map ingredient | `ingredient.black-beans` | Links to the cooking map (02) |
| vegetarian | yes / check | Products marked "check" are flagged in recipes (for example a Parmesan) |

### Stock items (what is in a place now)

A stock item is a product in a place: amount (full / some / low / out, or a count), location, the
date it came in, and a "probably gone after" date for fresh items.

### Places

Home and a second kitchen (a family home) to start, and more can be added. **The active place** is picked at the top of the app,
and recipes use only its stock. A second kitchen's stock can stay rough: a short list of what's usually there,
mostly as always-there items.

### History

Every change is an event (added, used, set level, gone off, undone) with its source (receipt, recipe,
"I cooked", swipe, fridge glance). The current stock is worked out from the events. That makes every
change undoable and lets the journal and cuisine rotation see meals cooked without the app.

## 2. Ways stock comes in

1. **Aldi receipt photo** (Stage 2).
   - The photo is shrunk on the phone and sent to Haiku 5.5, which returns the receipt's lines as
     structured data (text as printed, quantity, price).
   - Each line is looked up in the **receipt dictionary**, a map from the printed text
     ("SPCY BEAN SPRL") to a product. Known lines go straight in.
   - Each unknown line becomes **one question card**: Haiku's best guess, with options to fix it. What
     is it? Where does it live? What's in a pack? Is it a vegetarian check? The answer is stored in the
     dictionary, so the same line never asks again.
   - Non-food lines (bags, cleaning) can be marked "ignore always".
   - Loose items priced by weight ("0.612 kg @ …") come in as a level ("full").
   - It ends with a one-screen summary: "Added 23 items · 2 questions answered", with undo.
2. **Quick add**: type or dictate (with the keyboard's microphone) "2 aubergines, feta". Known products
   fill in their location and pack size. Unknown ones ask the same card as a receipt.
3. **Repeat a list**: "the usual" for regular buys, one tap.

## 3. Ways stock goes out

1. **Recipe end.** The amounts used are pre-filled from the recipe and editable ("I used the whole
   onion"); one tap confirms. (04 § Taking stock off.)
2. **"I cooked…" box**, for meals cooked without the app (Stage 4). The cook types or dictates "pasta
   with half the mushrooms and two eggs". Haiku turns it into proposed changes against the current
   stock (mushrooms: some → low, eggs: 6 → 4, pasta: some → some). The cook confirms or fixes them with
   one tap each. The meal goes into the journal with its cuisine, so rotation stays honest.
3. **Swipe on the kitchen list**: low / out / used, one gesture.
4. **Fridge glance** (Stage 4). Fresh items past their "probably gone after" date gather into a short
   list on the home screen: "4 things to check". Each one is still here / gone / going off. It's never
   a full stock-take. Items going off are moved to the front for the next recipe ("use it soon").
5. **Ran out**: always-there items are only ever touched by tapping "ran out", which adds them to the
   shopping list.

## 4. Leftovers

When a meal is cooked for more than one night (D12), the extra portions become a stock item in the
fridge: "Leftovers: squash and lentil lasagna, 2 portions", with a fresh life from the recipe's storage
note (usually 3 days) and its reheating note. Eating one is a single tap ("had a portion"). Leftovers
near their end lead the fridge glance. Freezable leftovers can be moved to the freezer, which extends
their life.

## 5. Shopping list (small, falls out of the rest)

"Ran out" and "low" items, plus anything a chosen recipe flagged as "you'd need to buy", gather into a
list for the next Aldi trip. There's also an **"inspire me" slot**: CupboardCalc suggests one or two unusual
ingredients that would open new meals given what's already in the kitchen (an optional AI call).

## 6. Rules

- Nothing in stock changes without a visible confirm, except the cook's own swipes, which can be undone.
- Every change is an event and can be undone.
- AI suggestions about stock (receipt reading, "I cooked…") are always shown as proposals first.
- The receipt dictionary, products and stock are personal data (CLAUDE.md): never in git.
