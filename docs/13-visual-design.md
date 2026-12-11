# 13: Visual design

> Status: **approved** (D24) · 2026-12-09. Was: mockups awaiting the cook's approval · 2026-12-09 (Stage 0, step 2, D18). Phone screens 1–10 and Mac screens M1–M5. Nothing here is
> built until they're approved; changes the cook asks for are made in the mockups first.

![The ten mockup screens](design/mockups.png)

The source is [`design/mockups.html`](design/mockups.html): open it in a browser. It's plain HTML and CSS
with fake data, using system fonts so nothing is fetched. The PNG is a headless-Chrome screenshot of it at
1700 px wide.

## 1. The feel

Calm, warm, and legible at arm's length. A kitchen app is used with wet hands, in a hurry, sometimes in the
dark. So:

- **Two themes with two jobs.** Light (warm paper) for the kitchen list, shopping and planning. **Dark and
  large on the cooking screen**, which keeps glare down and lets the step text be read from the hob. The cooking
  screen keeps the device awake.
- **One idea per screen**, with one main button at the bottom where a thumb reaches it.
- **Nothing decorative.** The only illustration is the small sprout in the wordmark.

## 2. Colour (meaning first)

| Token | Light | Dark | Means |
|---|---|---|---|
| `--bg` | `#F5F2EA` | `#121512` | Page |
| `--card` | `#FFFFFF` | `#1B201C` | Cards, lists |
| `--ink` / `--quiet` | `#1D221E` / `#687068` | `#EDF0EA` / `#A1AAA0` | Text / secondary text |
| `--leaf` | `#2E6A49` | `#7CC79A` | **Fine / go**: main buttons, levels, the map |
| `--saffron` | `#C98A12` | `#F1B843` | **Time or attention**: timers, use soon, the fridge check, "?" guesses |
| `--tomato` | `#B9442C` | `#EE7A61` | **Only** "out" and the AI cap notice |
| friend's notebook | `#6A3E8E` on `#EFE7F7` | | Anything that comes from the friend's notebook |

Each colour has one meaning everywhere, so a colour seen anywhere can be read without a key.

## 3. Type

- UI: the system sans (SF Pro on Apple devices).
- Headings and recipe names: the system serif (New York on Apple, Georgia elsewhere), for the warmth of a
  cookbook.
- Cooking step text: 23 px, weight 500, line height 1.35. Timers use tabular figures.
- If the cook wants a distinct typeface later, it's bundled with the app (never fetched) and listed in docs/09.

## 4. Parts used across screens

| Part | Looks like | Used for |
|---|---|---|
| Level bars | Three short bars: full ▮▮▮, some ▮▮▯, low ▮▯▯ (saffron), out (red outline) | Stock levels (03 §1) |
| Count badge | Green number in a soft pill | Countable stock |
| Pills | Rounded choices; filled green = picked | Options, answers, places |
| Check card | Saffron panel | Fridge glance (03 §3) |
| Lanes | Thin horizontal bars per job on a shared time line, a vertical "now" line | Parallel steps in a recipe (04 §5) |
| Timer tiles | Saffron tiles with big digits | Running timers |
| Cue bar | Full-width green bar with "Done" | "Put the kettle on now" |
| Why | Indented line with a green rule | Why tags (02 §2) |
| Level dots | ●●○ | Map level: shown, named, yours (02 §3) |
| Bottom sheet | Slides up over the current screen | "I cooked…", quick add |
| Notice | Soft red panel, plain sentence, the date | AI cap (05 §5) |

## 5. The screens

1. **Kitchen** (home): the place picker, the fridge check card, stock by location, "+ Add · Receipt".
2. **Receipt question**: one unknown line per card, with CupboardCalc's guess already picked; progress through the
   receipt.
3. **Cook**: "Make me a meal", the rotation hint, toggles, cheap ↔ rich, people and nights, free text,
   "I'll plan it", "Cook again".
4. **Three ideas**: cuisine, time, nights, what it uses up, the lesson.
5. **Cooking** (dark): lanes, timers, cue, the step, why, a flashcard while it simmers.
6. **Taste checkpoint** (dark): before and after, "What changed?", the friend's tip.
7. **Finish**: stars, an optional line and its answer, stock changes pre-filled, one tap.
8. **"I cooked…"**: one line in, proposed changes with ✓ or ?, one tap.
9. **Map: a template**: the lasagna's slots and what has filled them; the level.
10. **At the cap**: the notice, the AI button greyed, Cook again brought forward.

## 6. The Mac

![The five Mac mockup screens](design/mockups-mac.png)

Source: [`design/mockups-mac.html`](design/mockups-mac.html). Both sets share `design/mockup-base.css`.

On the Mac, CupboardCalc is installed from Chrome as its own window (no tabs or address bar), D23. The phone's bottom tabs
become a **sidebar**, with Settings, the sync status and the month's AI spend at its foot. The wide screen is
used to show more at once rather than bigger:

- **M1 · Kitchen**: all four places side by side, the shopping list under Side, the fridge check, and a drop
  zone for receipt photos (or AirDrop from the phone). ⌘K searches; right-click does what a swipe does on the phone.
- **M2 · Receipt**: the whole receipt as one table, unknown lines highlighted, answered in a side panel;
  Return saves.
- **M3 · Cook**: options on the left; the three ideas on the right, with a preview of what the picked one uses
  and how its jobs overlap.
- **M4 · Cooking** (dark): the recipe's whole time line to scale with a "now" line; all steps on the left; the
  current step large; timers and the flashcard on the right. The sidebar hides; space moves to the next step,
  Esc leaves.
- **M5 · Map**: every idea with its level; a template opens to its slots, the meals cooked from it, and
  what the reflections taught.

## 7. Questions for the cook

- ~~Does the overall look feel right?~~ Yes (D24).
- ~~Phone tab bar: should Settings be a fifth tab?~~ Yes (D25): Kitchen · Cook · Map · Journal · Settings.
- Anything missing from the cooking screen?
