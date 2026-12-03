# Plate title generator

Give each feed post a short title grounded in what the person ate. Use the meal’s saved dishes and, when available, their verified station and meal period. A confirmed salad can read **Feta & Olive Salad**. When the selection is ambiguous, a title such as **Feta, Spinach & Olives** still makes the post easy to scan. A TypeScript formatter generates every title from existing meal data without an external API call.

## What the reader sees

Show the title once near the top of the post card. Keep the full dish list and the author’s caption available. Use the same title on the main feed and on profile posts. Aim for three to six words and a maximum of 50 characters. Short dish names such as **Cheese Pizza** can stand on their own.

## Formatter

Build a pure TypeScript formatter with four steps and a small set of data tables.

1. **Normalize.** Trim and deduplicate names, retaining qualifiers such as *vegan*, *halal*, or *spicy* as part of the dish identity. Shorten known phrases with a small alias table whose entries preserve those qualifiers. Sort equal-priority items by normalized name, then dish ID. The feed query supplies no reliable selection order.
2. **Identify supported groups.** A build-your-own title needs an anchor and corroborating context. Verified station and meal period can support a leafy base plus toppings as a salad, or eggs plus fillings as a breakfast omelet. A named finished dish such as *Greek Salad* is its own anchor and works from names alone. A loose list of ingredients from an older post does not establish a recipe. Group a supported composite before choosing an entrée so a filling does not get promoted to a standalone dish. Treat the menu’s `isMain` signal as a ranking hint. Use a named standalone entrée or recognizable dish category to support that role.
3. **Select and render.** Use `{details} {base}` for a supported composite and `{dish}` for a single selection. Treat a composite plus a separate entrée as two dishes and name both if they fit. Keep a finished salad intact when other items lack verified provenance. Use `{main} with {side}` only when the accompaniment has a supported side role, such as rice pilaf alongside a named entrée. Otherwise use a list of up to three selected names. Rank details by a small priority table with a default for unknown foods. Prefer distinctive items over routine extras. Use **Dining Hall Plate** when there are no usable names.
4. **Enforce the length cap.** Try a verified short alias, then drop the lowest-priority details or list entries. For a single long name with no alias, use a recognized dish type with its qualifier, such as **Vegan Lasagna**, when the type appears in the saved name. Otherwise use **Dining Hall Plate**. Keep whole words and preserve qualifiers on any item the title names.

Keep the station and anchor rules in one table. Start with verified Salad Bar and breakfast Omelet Bar combinations. The anchor and any named details must come from the same verified hall, originating tab, date, and station. Use saved dish names for other stations, including Bagel Bar and BYOB, until fixtures justify a specific rule. Name and priority tables apply across dishes. A new ingredient needs no dedicated branch.

| Saved selection | Example title |
|---|---|
| Salad Bar · spinach, feta, tomato, cucumber, olives, vinaigrette | Feta & Olive Salad |
| Omelet Bar · eggs, mushrooms, cheddar, onions, peppers | Mushroom & Cheddar Omelet |
| Omelet Bar at lunch · tofu, rice, kimchi | Tofu, Rice & Kimchi |
| No station · spinach, feta, tomato, cucumber, olives, vinaigrette | Feta, Spinach & Olives |
| Grilled chicken breast, rice pilaf, broccoli, roll, butter | Grilled Chicken with Rice |
| Cheese pizza, fried chicken, apple | Cheese Pizza & Fried Chicken |
| Cheese pizza | Cheese Pizza |
| Vegan roasted butternut squash and wild mushroom lasagna | Vegan Lasagna |

## Where it fits

The feed and profile post queries already return dish IDs and names. Add the formatter next to the feed card and derive titles from that data for new and existing posts. The name-only path needs no migration, backfill, or extra request. Use an entrée signal or station only when the data already establishes it. The name-only path covers existing posts and ambiguous dishes. [Feed queries](../features/feed/queries.ts) · [Post card](../features/feed/post.tsx)

For station-aware titles, carry each selected dish’s originating tab and station for manual and scanner-assisted meals. Verify against the authoritative rows for that dish’s exact hall, tab, and service date. Levering meals can span tabs, so retain the existing cross-tab save behavior and leave provenance unknown when a selection could match multiple rows. Search results and scanner chips that collapse duplicate food IDs carry provenance only if they identify the selected row or the food resolves uniquely in scope. Store verified provenance on the meal, keyed by saved dish ID, and return it through the existing post query. Existing `menu_items` rows cannot recover station choices. Unavailable provenance, including before the migration is applied, uses the name-only path. [Meal save action](../features/ranking/actions.ts) · [Provenance migration](../supabase/migrations/20261203130000_plate_title_sources.sql)

## Verification and rollout

1. Build fixtures with expected or explicitly allowed titles for build-your-own meals with five or more items, stations that change by meal period, mixed mains, single dishes, sides-only plates, duplicate names, unknown dishes, long names, empty names, and legacy posts. Include ingredients that occur at multiple stations and meals with misleading main hints.
2. Require every fixture to return one title of at most 50 characters, preserve qualifiers on named dishes, avoid unsupported food claims, and return the same title when dish order changes. Where evidence is ambiguous, require the grounded list or generic fallback. Check the same title appears on feed and profile posts.
3. Review 30–50 representative posts, with dedicated fixtures for rare cross-tab and mixed-station cases. Track unsupported claims as hard failures, and report specificity and fallback rate separately for each plate type. Include similar meals from the same station to check whether titles distinguish them. Use those results to refine aliases and station rules.
