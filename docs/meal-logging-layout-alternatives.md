# Meal logging and ranking layout alternatives

People take a photo when they sit down and know how the meal tasted when they finish. Today those moments are separated by a return trip through a menu that also serves people deciding what to eat. Make **Save for later** a visible result of taking a photo, give unfinished meals a reliable return point, and keep menu browsing free of selection controls until the user starts logging.

## What the app does today

- The [menu picker](<../app/(app)/dining/[slug]/menu-picker.tsx>) shares browsing, scan, item selection, and review. It hands a selected meal to /rank via a [tab-scoped draft](../features/ranking/draft.ts) that requires at least one dish.
- [RankDraft](../features/ranking/components/RankMeal.tsx) takes a verdict and any comparisons, then the [server action](../features/ranking/actions.ts) writes the meal and rank. The action currently chooses today's date and uses separate writes with soft-delete compensation if ranking fails. Older pending meals already have a separate ranking path.
- The [scanner](../features/plate-scan/scan-plate.tsx) can suggest items and attach the selected photo. Model loading and unsupported HEIC must stay off the critical path. The known limitations and consent rules are in the [scanner plan](food-recognition-plan.md) and [TODO](todo.md).

## A. Camera-first capture with a Home resume card

Give Home and the menu a visible **Log meal** entry. The menu stays a browse-first view with hall, date, and meal filters. **Log meal** from the menu prefills the visible hall and service only if they are relevant to the capture time. The user verifies the context before posting.

```text
Home → Log meal → Take photo / Choose photo / Add items manually
                 → Save for later | Add items now
Home → Finish meal · FFC lunch → Add or confirm items → Rank → Post
```

- When the camera closes, show the preview and **Save for later** as the primary action. Start the local draft write as soon as a valid photo is available. **Save for later** exits after the write commits. Show **Saving…** while it runs and **Draft saved on this device** only after IndexedDB confirms the write. Show a retry if saving fails. A photo alone can start a draft.
- Place **Finish meal** below the Home header and above posts. With several drafts, show the most recent and a **View drafts** link with a count. Each draft also appears in a **Meal drafts** list with thumbnail, date, hall/service or **Choose menu**, and last completed step. Existing server-side **Rank it** entries appear under a separate heading.
- Resume at the first unfinished step. At item review, show the photo, context, any saved items and one **Add items** action. Run scanner suggestions only when requested or when the user opens a ready scan result. The manual picker works throughout. After confirming at least one item, proceed to ranking and explicit **Post meal**.
- Best for people who already open the app at the table. The main cost is adding a direct entry point and recovery path for photos taken in the native camera. Validate with a cold app launch and with a photo picked from the library after eating.

## B. Browse and Log modes on the menu

Keep the user's place in the dining menu. Add a clearly labeled **Browse menu | Log a meal** control at the top. On initial visit, Browse is selected. **Log a meal** opens a dedicated view with its own selected items and draft state. Give Log and each draft addressable routes so Back returns to Browse and reload restores the draft. Returning to Browse restores the hall, service, date, and scroll position. A signed-out deep link returns to the same route after login, subject to local account ownership.

```text
Menus → Browse menu → Log a meal
   Photo only → Save for later or add items
   Checklist → Review meal → Save for later or rank → Post
Menus → Continue meal → Resume first unfinished step
```

- Browse shows menu sections, dish details, and Want to Try. Log shows the hall and meal context, a photo action, item search, checkboxes, and a sticky action labeled **Review meal** once an item is selected. Keep the action accessible above the keyboard and bottom navigation. Review shows **Save for later** and **Rank meal**. A photo-only draft can be saved from the capture screen without opening Review.
- Saving returns the user to Browse and places **Continue meal** below the mode control. With multiple drafts, **Continue meal** opens the shared **Meal drafts** chooser, with date, hall, thumbnail, and last step. Home shows a compact **Meal drafts** link so returning users can bypass the menu.
- Changing browse filters never mutates the draft. The same date, hall, and service change rules apply in all three layouts.
- Best for diners who already use menus to identify dishes. The risk is mode confusion. Test whether first-time users can tell Browse and Log apart and return to a draft after visiting another hall.

## C. Meals inbox with a dedicated capture and finish flow

Give **Meals** a durable entry in mobile navigation and keep Home focused on the feed. In the prototype, test **Meals** with a visible label in the current Menus slot with **Browse menus** as a prominent link at the top of Meals. Keep a direct **Log a meal** link from each menu to its contextual draft. Keep **Menus** as a separate tab only if the navigation has room without shrinking tap targets. The Meals screen opens with **Start a meal**, followed by **Needs finishing**, then ranked history or a link to it.

```text
Meals → Start a meal → Add photo or items → Save for later
Meals → Needs finishing → Open meal → Confirm items → Rank → Post
```

- Open capture as a dedicated page with photo and manual start. After capturing a photo, **Save for later** puts it at the top of Needs finishing. If the diner is done, **Finish now** opens the same editor. Users with no photo can start with a dish and use **Save for later** as soon as the first item is saved, or continue straight to review.
- Each inbox row shows a photo thumbnail when available, a hall/meal or **Choose menu** label, capture date, and **Continue**. Existing pending unranked meals retain their existing **Rank it** route and remain distinguishable from private drafts. After confirmed publication, show **View post** on the success screen, remove the draft from Needs finishing, and show its ranked history entry.
- Add one lightweight **Finish meal** entry on Home while drafts exist. If reminders are tested later, require explicit opt-in, cancel on completion or discard, and deep-link to the draft. Release one relies on in-app resurfacing.
- Best for frequent diners with several open meals and for users who expect photos to be discoverable later. The main cost is navigation space. Test whether first-time users can find both today's menu and the correct unfinished meal.

## Shared behavior and technical requirements

| Moment | Required behavior |
| --- | --- |
| Starting | A photo, a manual item, or a native-camera library pick can start the flow. Signed-out users can browse. Logging routes ask them to sign in before taking a photo, then return them to the intended route and public hall/service context. If the session expires during editing, hold unsaved input in memory until reauthentication as the same account. Restore committed changes from that account's draft after reload. A different account sees its own drafts only. Permission denied, camera unavailable, unsupported HEIC, model delay, or scan failure leaves manual entry available. Keep a working photo when inference fails. When decoding itself fails, offer another photo or no photo. |
| Saving | Create the draft on the first accepted photo or manual item, then auto-save changes and show saved status. Closing before the first commit may lose the draft. Use a per-draft revision checked on each write so a stale tab cannot overwrite newer edits or resurrect a deleted or published draft. A conflict opens the current copy and keeps unsaved edits available for manual recovery. Release-one storage uses IndexedDB for draft metadata and normalized photo bytes, partitioned by authenticated account. Same-browser reopen is supported. Storage failure shows **Keep editing**, **Retry save**, and, where possible, **Continue without photo**. Message browser/device limits at save time. Sign-out hides drafts and account switching never reveals another account's entries. |
| Resuming | Use a stable draft ID. Preserve original capture or import time separately from the editable **Meal date**, hall, and service. A library pick defaults to an unconfirmed meal date and asks for confirmation at review, with today proposed in Eastern time. Camera capture proposes the Eastern service date at capture. Preserve photo, selected food IDs with source context, optional caption, and rank progress. Save each comparison answer with the ranking-list revision. If the list changes, preserve the verdict and refresh comparisons before posting. Display the meal's original date and timezone context on the review screen. |
| Choosing items | Use the exact dated service menu for ordinary halls and preserve the configured shared-menu exception for Levering. Resolve that exception on the server through the hall configuration. Current dish validation can look in other service tabs, so tighten ordinary-hall eligibility for this flow. Label scan results as suggestions. Never add suggestions without confirmation. Merge duplicates by food ID, preserve verified station provenance, and allow manual search in the chosen service. On a date, service, or hall change, show the proposed removals and require confirmation before revalidating. Preserve the original selection and context until the new choice commits. Keep browsing today's menu available separately. |
| Finishing | Require at least one verified item and the existing verdict/comparison flow. Show an explicit **Post meal** action with photo, items, and caption visible before publishing. State **Posts are public** to reflect existing meal access. The following feed is a distribution surface and does not limit who can view a post. Allow removal of the photo. Scan consent remains independent of attaching a meal photo and uses existing controls. |
| Publishing | Move photo upload into publication and switch both scanner attachment and meal-photo picker paths to local draft bytes. Re-encode decoded images, strip metadata, and never persist unsupported original bytes as if they were a usable preview. Existing public meal photo storage is unsuitable for private drafts. Release is gated on an owner-only staging path and a publication design with defined visibility, recovery, and cleanup. Authenticated server code validates ownership, service/date, and item IDs. Check the ranking list revision under the same transaction or lock as publication. On a mismatch, preserve the verdict and ask the user to resume comparisons. Make retries idempotent per account and draft ID, with a server status lookup for an ambiguous response. Meal creation and ranking must commit together or remain invisible until complete. Duplicate taps and lost responses must resolve to the original post. Persist a publishing marker with the draft ID before making the network request and check the server status before enabling edits on reload. Keep the draft until success is confirmed. While status is uncertain show **Checking post…** or **Check status**, disable editing/discard until reconciliation, and only expose **Retry post** for the same draft ID. Let the user leave and resume status checking later. Resolve to posted, actively publishing under a bounded lease, or safe to edit and retry after the server confirms no post committed and reconciles failed staging. A missing response or an expired client timer cannot unlock the draft on its own. |
| Clearing | Offer **Discard draft** with confirmation. On successful publication, clear local bytes and reconcile any pending entries. Use a proposed seven-day inactivity limit for local drafts, with the expiry shown in the draft list. Keep unresolved publishes until reconciliation and never treat an expired local draft as authorization to remove a published meal. Delete abandoned staging uploads on a bounded schedule. |
| Access | Preserve readable labels, visible focus, a logical reading order, keyboard navigation, adequate tap targets, and announced save errors. Desktop uses the same ordering and labels with a side panel or focused page. |

### Return cue and privacy defaults

- After a successful capture save, show **Finish when you're done eating** and the variant's return path. A points to **Home → Finish meal** above posts. B points to **Menus → Continue meal** and uses a compact Home link. C points to **Meals → Needs finishing** and uses a compact Home link. Restore each cue on subsequent visits, including after a fresh launch, until the draft is resolved. Suppress it for a signed-out session. These in-app cues help once the user returns. They cannot remind someone who never opens the app.
- If off-app reminders are needed, prototype **Remind me in 45 minutes** after save, with an editable time and a single reminder per draft. Release it only on platforms with verified background delivery, cancellation, and deep-link behavior. Handle declined permission with the normal Home cue. The notification says **Finish your meal** without photo, hall, or food details. No timer that depends on an open browser tab.
- Private-draft scans run inference on-device. Disable scan diagnostic writes, item interaction events, and vector uploads in this entry point before publication. Preserve optional scan attribution locally only if it can be linked after the meal commits and existing consent and server validation still permit it. Start with no draft scan telemetry if that linking cannot be supported. Keep photo bytes, draft IDs, food IDs, and dish names out of product funnel events.

### Dependencies to resolve before implementation

- **Cross-day posting.** Capture the service date in the app's dining timezone and verify it on the server. The current server action uses today's date. Add explicit dated publication and validate historical menu coverage before advertising overnight completion. If the exact menu is temporarily unavailable, retain the date, photo, and item selections and offer a retry. If the date is outside the supported window or the historical service cannot be verified, explain that posting is blocked. Offer an explicit correction for a mistaken date/service or discard. Never silently use today's menu. Surface a draft's posting deadline independently of its inactivity expiry. Propose today plus the prior seven Eastern calendar days, with a validated snapshot or exact-date live menu. Keep the feed ordered by publication time and show the actual meal date for late posts. Confirm snapshot coverage and how ranked history and Eatmap count meals by service day before rollout.
- **Posting semantics.** Design the atomic publication and idempotency changes with the existing ranking constraints and RLS. Verify the post cannot briefly appear without its rank or photo permission. Keep scan attribution and analytics retryable and separate from publish success. A photo retained in a draft does not imply telemetry or model improvement consent.
- **Persistence boundary.** No cross-device sync in the first release. If users need it, design account-owned draft records and private media with retention controls before adding it. Browser cache eviction and private browsing can lose drafts. A native-camera photo remains available through the device's photo library according to its settings.
- **Files.** Split browse and logging concerns in [menu-picker.tsx](<../app/(app)/dining/[slug]/menu-picker.tsx>). Replace the tab handoff in [draft.ts](../features/ranking/draft.ts) with durable draft IDs and import a current-tab session draft only when its owner was already verified and bound at creation. The existing draft format has no owner field, so clear unverifiable drafts after explaining that they need to be recreated. Use [meal-photo-picker.tsx](../features/ranking/components/meal-photo-picker.tsx) for normalization without immediate public upload. Add resume surfaces in [Home](<../app/(app)/feed/page.tsx>) and [navigation](<../app/(app)/bottom-nav.tsx>) as appropriate. Update [RankMeal.tsx](../features/ranking/components/RankMeal.tsx) and [actions.ts](../features/ranking/actions.ts) for explicit review, dates, and a resumable publishing contract.

## Compare the alternatives

| | A. Camera-first | B. Browse and Log | C. Meals inbox |
| --- | --- | --- | --- |
| Start before eating | Global Log meal, then photo | Log mode, then photo | Meals, then Start a meal |
| Return after eating | Home resume card | Continue meal on Menus or Home | Needs finishing inbox or Home |
| Browse separation | Dedicated menu browse | Explicit modes on the menu | Separate menu and meals destinations |
| Main usability risk | User captured outside app | User gets lost between modes | User cannot find the new destination |
| Main implementation cost | Capture entry and resurfacing | Split menu state and preserve browse context | Navigation change and inbox layout |

Prototype **A** first because it directly addresses the gap between taking a photo and ranking. Use **B** as the comparison for users who habitually begin in Menus. Test **C** with frequent diners who have several drafts before allocating a navigation slot. These are design alternatives with the same persistence contract. Select one after testing.

## Acceptance scenarios

Test each prototype with a first-time mobile user viewing the menu, a diner who takes a photo and closes the tab, and someone coming back from the native photo library. Repeat with an iPhone HEIC file, camera denial, slow or failed model load, a dinner that resumes after midnight, two drafts from the same hall, a changed ranking list, and a network timeout during publish. Test returning via Home, Menus, Back, backgrounding, and a fresh launch. Close the app immediately after capture and again during the first write. Verify the save message tracks the committed write. In two tabs, test conflicting edits, discard during publish, and switching accounts. Use a keyboard and narrow viewport as well as desktop. In every case, check that draft state remains accurate, the user can find the next action, and a published meal appears only once.

Compare against the current flow using time and taps from photo to saved draft, time and taps from return to ranking, unassisted draft recovery, browse task completion, publish completion, and incorrect duplicate or date outcomes. Record median and slow cases and where users hesitate. Set targets after measuring a baseline. Keep photo bytes and food selections out of product analytics.
