# App Store listing and release

What to enter in App Store Connect for the iPhone app, and what to check before each release. The reasons are in the [design doc](ios-app-plan.md#app-store-review-requirements).

## Before the first submission

These need a person, and most need someone outside the team:

- [ ] An Apple developer account, held by whoever will own the app for years. Moving it later means migrating everyone who signs in with Apple.
- [ ] The permanent website domain. Links into the app are tied to it, and changing it needs a new build.
- [ ] JHU's answer on the name "Slopkins", and on "Johns Hopkins" and "JHU" in the text below.
- [ ] The written terms for each menu source, ready to send if Apple asks (guideline 5.2.2).
- [ ] `name` and `BUNDLE_ID` in `apps/mobile/app.config.ts` settled. The bundle id can't change after the first upload.
- [ ] Sign-in, push and link setup from the [app README](../apps/mobile/README.md), on the production project.
- [ ] The current state age-verification rules (Texas, Utah, Louisiana) read, and whether Apple's Declared Age Range API applies to an app rated 13+.
- [ ] EAS offers an Xcode 27 image. Uploads need the iOS 27 SDK from April 2027.

## Listing

| Field | Text |
| --- | --- |
| Name | Slopkins |
| Subtitle (30 max) | Rank your dining hall plates |
| Category | Food & Drink; second: Social Networking |
| Price, countries | Free. United States only |
| Keywords (100 max) | `dining hall,college,campus,food,menu,meal plan,ranking,friends,rate,johns hopkins,baltimore,ffc` |
| Privacy policy | `https://<the website>/privacy` |
| Support page | `https://<the website>/terms` (it has the contact address) |
| Copyright | The year, and whoever holds the Apple account |

**Description**

> Which plate was better?
>
> Slopkins ranks your dining hall meals the honest way: by comparing them. Say whether you liked it, answer a few "which was better?" questions, and your plate gets a score and a spot on your list.
>
> • See today's menus for every dining hall at Johns Hopkins, and what's open now
> • Check what other students scored each dish before you get in line
> • Add a photo and tag who you ate with
> • Follow friends, and like and comment on their plates
> • Save dishes to try, and hear when a favorite is back
> • Look up nutrition, ingredients and allergens
>
> You can browse the menus without an account.
>
> Made by students. Not an official Johns Hopkins University or Hopkins Dining app. Menus, nutrition and allergens come from the dining halls and may be wrong. If you have an allergy, ask the staff.

**Screenshots** (6.9-inch iPhone, 1320 × 2868, from the reviewer account): a hall's menu with scores, "Which plate was better?", the score with confetti, the feed, a profile with its eatmap, Explore. Use the team's own photos and nobody else's name or face.

## Age rating

Answer yes to user-generated content and to social media features, and no to everything else. Expect 13+, which matches the privacy policy.

## Privacy answers

Tracking: **no**. Every type below is linked to the person, and used for app functionality only.

| Apple's type | What it is here |
| --- | --- |
| Name, Email address | From Apple or Google sign-in |
| User ID | The account, username |
| Device ID | The push token, only with notifications on |
| Photos or videos | Meal and profile photos |
| Other user content | Captions, comments, rankings, bio, reports |
| Customer support | Mail and feedback sent to the team |

The app has no analytics or ads code. If a crash reporter is ever added, add Crash data (not linked) here and in `/privacy`, and send no user ids or post text to it.

## Notes for the reviewer

> Slopkins is for Johns Hopkins students to rank dining hall meals.
>
> No login is needed for the menus: tap "Just browse the menus" on the first screen, then a hall.
>
> Demo account: sign in with Google as [address], password [password]. It already has ranked plates. To log a new one: Menus → a hall → tap a dish → Rate.
>
> Report and block: ⋯ on any post, comment or profile. Blocked people are listed in Settings (the ☰ button).
> Filter: posts, comments and profiles with banned words are refused.
> Delete account: Settings → Delete account.
> Contact: Settings → Email the team.
>
> Dining halls close between terms. If a menu is empty, pick another day at the top.

Make the demo account in the app with a Google account the team owns, without two-step login, and pick its username. Then fill it:

```bash
npx tsx --env-file=.env.local scripts/seed-review-account.ts <username>
```

Submit while the halls are serving, because an empty menu looks like a broken app. Deleting the demo account is part of the review, so check that it still exists before each submission.

## Release checklist

Migrations and the website go out first. Then, on two real iPhones, one small and one large:

- [ ] Sign in with Apple and with Google. Hide your email with Apple once.
- [ ] Add the other login in Settings, sign out, and get back into the same account with it.
- [ ] Log a plate with a camera photo and rank it. Do it again in airplane mode, then turn the connection on and tap Try again: one post, not two.
- [ ] Close the app halfway through ranking. The plate is still there.
- [ ] Menu days and "open now" are right late in the evening, and with the phone set to another time zone.
- [ ] A photo uploads on campus Wi-Fi and on cellular, and holds no location.
- [ ] Get a push for a comment and a follow, tap each with the app closed and open. Sign out: no more pushes.
- [ ] Tap a post link in Messages with and without the app. Browse the website in Safari: it stays in Safari, and signing in there works.
- [ ] Report, block and unblock. Delete an account, then check that its photos are gone.
- [ ] Largest text size, VoiceOver on the comparison screen, Reduce Motion, dark mode.
- [ ] The keyboard never covers the comment box or the caption.

The scripted version of some of these is in `apps/mobile/.maestro`. Turn on manual release for 1.0 and phased release for updates.

## Watching it

- **Crashes:** App Store Connect → TestFlight or Analytics → Crashes. Nothing to install.
- **Saving meals:** set an alert on the website's host for when `POST /api/v1/meals` answers 5xx for more than 5% of requests in an hour. That's how a change in a menu source shows first.
- **Reports:** answer them within 24 hours. The query is in the [safety README](../features/auth-social/safety/README.md).
- **Use,** in the Supabase SQL editor:

  ```sql
  select r.created_at::date as day, count(*) as plates, count(m.client_id) as from_the_app
  from plate_rankings r join meals m on m.id = r.meal_id
  where r.created_at > now() - interval '30 days' group by 1 order by 1 desc;

  select created_at::date as day, count(*) as new_accounts
  from profiles where created_at > now() - interval '30 days' group by 1 order by 1 desc;
  ```
