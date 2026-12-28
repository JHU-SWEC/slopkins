# Safety: blocking and reports

## What users can do

- **Block** someone from the ⋯ on their post or profile. Blocking unfollows both ways. While signed in, neither person sees the other's posts, comments, likes, tags or follows, and the blocked person can't follow the blocker, comment on their posts, or open their profile. The blocked person isn't told. **Unblock** is on the blocked person's profile.
- **Report** a post (⋯ on the post), a comment ("Report" under it), or a profile (⋯ on the profile). The reporter picks a reason and can add details. What they reported disappears for them right away. Everyone else still sees it until the team acts.

Signed-out visitors aren't affected, since everything they see is public.

## How it works

- `supabase/migrations/20261208140000_blocks_and_reports.sql`: the `user_blocks` and `content_reports` tables, `block_user`, `unblock_user`, `report_content`, and the read policies.
- The feed, comments, notifications and follow lists all read through security-invoker RPCs, so the **select policies** hide blocked and reported content everywhere at once. Each table's `anon` policy is unchanged; the `authenticated` one adds the block and report filters.
- Triggers on `follows` and `meal_comments` stop following or commenting across a block, including through `add_comment`.
- Deleting an account keeps the reports that person sent, with `reporter_id` cleared, and the reports about their posts, comments and profile (and other people's comments under their posts), with `meal_id`, `comment_id` or `profile_id` cleared. Each report keeps a copy of what it was about, taken by a trigger when it's made (`20261228200100_keep_reported_content.sql`): `reported_kind`, `reported_user_id`, `reported_username` and `reported_body` (a post's title and caption, a comment, or a profile's name, major and bio; never photos).
- `report_content` allows 20 reports per person per day. It takes a per-person lock before counting (so many calls at once can't all get in) and counts before looking up the target.

## Handling a report

Each new report is emailed to **jhuswec@gmail.com**. The email has a link and a copy of what was reported. To handle it:

1. In Supabase, open **Table Editor → content_reports**. Find the report number from the email.
2. Open the link and decide whether it breaks the rules.
   If the link is gone, the post, comment or profile was deleted: `reported_body` has its text, and `reported_user_id` finds other reports about the same person.
3. If it does, remove it the same way users delete their own things:
   - **Post:** in **meals**, set `deleted_at` to now for that `meal_id`.
   - **Comment:** in **meal_comments**, set `deleted_at` to now for that `comment_id`.
   - **Profile:** edit the offending field in **profiles** (username, display name, bio or photo). For serious or repeated abuse, talk to the team about removing the account.
4. Set the report's `status` to `resolved` (acted on) or `dismissed` (no action needed).

Open reports, newest first (SQL editor):

```sql
select r.id, r.created_at, r.reason, r.details, r.reported_kind, r.reported_username, r.reported_body,
  r.meal_id, r.comment_id, r.profile_id, -- empty once deleted
  p.username as reporter -- empty if they deleted their account
from content_reports r
left join profiles p on p.id = r.reporter_id
where r.status = 'open'
order by r.created_at desc;
```

## Text filter

The database refuses blocked words in posts, comments, ranking notes and profiles, so the website and the iPhone app follow the same rule (`20261223120000_text_filter.sql`, with the matching in `20261227140000_text_filter_matching.sql`).

- **The words** are in `blocked_terms`, which users can't read. They're built in `packages/core/src/safety/blocked-terms.ts` and saved by `scripts/seed-blocked-terms.ts`; until that runs, nothing is refused.
- **A word that's wrongly refused:** add it to `WORDS_ALLOWED` or `FOOD_ALLOWED` there and run the script again.
- **Old posts** aren't affected: text is checked only when it changes.
- Spelling tricks and photos get through. Reports are the backstop.

## Email setup

The report email uses the same Resend account and sender as friend invites (`RESEND_API_KEY`, `FRIEND_INVITE_FROM`). Set `SAFETY_REPORTS_EMAIL` to send reports somewhere other than jhuswec@gmail.com. Without these (e.g. on localhost) reports are still saved; only the email is skipped.
