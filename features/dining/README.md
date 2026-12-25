# Dining Hall Landing Page
Owner: Kyle Li
Nutrislice ingest, menus by meal for Levering/Nolan's/FFC, macros, top-ranked dishes first.

## Slop of the Week

`slop-of-the-week.tsx` (at the top of `/explore`) shows this week's best dish, worst dish, most divisive dish and top hall from everyone's ranked plates; `getWeeklyAwards` in `packages/core/src/dining/queries.ts` computes them. A dish or hall needs 3+ plates to win, the "slop" award only goes to a dish below the liked band (7), "most divisive" needs a 3-point gap between a dish's lowest and highest plate, the top hall needs at least two halls in the running, Top hall links to that hall's menu (dish rows will link to a dish page once there is one), and the card hides when nothing qualifies. Weeks run Sunday to Saturday (Nutrislice's menu weeks); until this week has a winner, the card shows last week's.

## Serving now

The laptop feed's "Serving now" column shows, for each hall, the meal being served now (or next) and its top two liked-band mains by community score (`serving-now.tsx`). `MIN_PICK_PLATES` is 1 while rankings are few; raise it to 3 later so one plate can't make a hall's pick. Levering, which has no meals, uses all of today's kitchens. The line is left out when nothing qualifies or the hall is done for the day. The landing page uses the same picks (`topPicks`) for one line, "Best right now: <dish> at <hall>" (`best-right-now.tsx`): the single best-scoring main across all halls, or nothing.
