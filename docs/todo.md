# Slopkins To-Do

Next features, in order.

1. [x] **Dishes and rankings in Supabase, tied to profiles**
   - Done in 875b142: meals, rankings, and comparisons are saved in Supabase (`packages/core/src/ranking/queries.ts`, `features/ranking/actions.ts`).
2. [x] **My list placed directly on the profile page**
   - Done in 0a50a85: it shows under Ranked dishes on the profile.
3. [x] **Feed and Activity pages populated with real rankings, plus photo uploads (in Supabase)**
   - Feed reads real meals and scores (#23); meal photos are added while logging and can be removed or the post deleted (soft delete).
4. [x] **Macros feature made into an optional add-on, off by default**
   - Toggle added in #19, switched to off by default after that (`app/(app)/dining/use-macros.ts`).
5. [ ] **Tappable plates: a post page**
   - Add a post page (`/p/[id]`) that shows one meal as the same card the feed uses (photo, notes, score, likes, comments).
   - Link each row on the profile's Rankings tab (`features/ranking/components/rankings-list.tsx`) to it, so tapping a ranked plate opens it.
   - Also useful for notifications ("Kyle liked your plate") and shared links. No database change needed.
6. [ ] **Want to Try: "On the menu today"**
   - On the profile's Want to Try tab (`features/ranking/components/WantToTry.tsx`), tag each saved dish that's being served today, e.g. "On the menu today · FFC lunch", linking to that hall's menu.
   - Check saved dishes against today's menus from the weekly cache (`getMenus` in `lib/menus.ts`), matching on the Nutrislice food id. No database change needed.
7. [ ] **Idea: water refill station ranker**
   - Potential feature: let students rank campus water refill stations (taste, temperature, flow, bottle filler or not), using the same "which was better?" pairwise ranking as plates.
   - Not scoped yet: would need a list of stations and their locations.
8. [ ] **HEIC photos from non-Safari browsers**
   - Chrome, Edge and Firefox can't decode HEIC (iPhone camera format), so a HEIC photo picked there can't be shrunk to JPEG on the device. It used to upload as-is (some pickers label HEIC `image/jpeg`) and then never display: meal #45's photo was one (HEIC bytes served as JPEG); fixed on 2026-12-01 by converting it to JPEG and re-uploading.
   - Now `use-meal-photo.ts` checks the file's real bytes and shows "use a JPG or PNG" instead. Safari still converts HEIC fine.
   - To support HEIC everywhere: lazy-load a HEIC decoder (e.g. `heic2any`, ~1 MB WebAssembly, LGPL libheif) only when one is picked. Skipped for now since it's rare (1 of 8 photos); revisit if people hit the message often.
9. [ ] **Hours of operation for the dining halls**
   - Show each hall's hours on its card on `/dining` when there's no top-rated pick to show (e.g. "Dinner until 8pm" or "Closed · opens 7am"), since `ServingNow` (`features/dining/serving-now.tsx`) renders nothing after the last meal or when no main scores in the liked band.
   - Nutrislice has no real hours: the school's `mon_start`/`mon_end` fields are disabled 7am–midnight placeholders. The hours would have to be entered by hand in `packages/core/src/halls.ts`, from JHU Dining.
