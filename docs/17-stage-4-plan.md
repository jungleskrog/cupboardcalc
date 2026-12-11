# 17: Stage 4 plan: Easy upkeep

> Status: **built and published** 2026-12-11 (v0.8.0) · go given 2026-12-11 ("yes" to building the 3d tool, then Stage 4).

**Goal:** the stock stays right without the cook doing stock-takes, including meals cooked without CupboardCalc. This is
requirement 3 in the brief, the one the cook called the hardest. Every task here takes a tap or two (01 §4).

| Part | What the cook gets |
|---|---|
| **"I cooked…"** | A box on the Kitchen: one line, typed or dictated ("pasta with the mushrooms, 2 eggs and loads of feta"). Haiku proposes the stock changes (≈0.06p); each shows ✓ or ? and can be changed; one tap confirms. The meal is logged for the Journal and the rotation (`meal.logged`). **Without AI:** a tick-list of the kitchen's items to set by hand |
| **Fridge check** | Fresh items past their usual life gather into a card at the top of the Kitchen: *still here*, *going off* or *gone*, one tap each. "Still here" stops asking for a while (half the item's life); "going off" marks it **Use now**, which leads the Kitchen and *Make me a meal* |
| **Usual life** | Items without a set life get a sensible default from their name and where they live (herbs 7 days, salad 5, mushrooms 6, bread 5, milk 7, fridge veg 10, …), so the check works for everything already in the kitchen, with no migration |
| **Shopping list** | Built by itself: items that are low or out (always-there ones once they've run out), plus anything added by hand or from a recipe's *to buy*. Tick when bought. **Inspire me** (≈0.05p): Haiku suggests one or two unusual ingredients worth picking up at Aldi, each with what it would open up given what's already there |
