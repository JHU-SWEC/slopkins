# Safety: blocking and reports

## What users can do

- **Block** someone from the ⋯ on their post or profile. Blocking unfollows both ways. While signed in, neither person sees the other's posts, comments, likes, tags or follows, and the blocked person can't follow the blocker, comment on their posts, or open their profile. The blocked person isn't told. **Unblock** is on the blocked person's profile.
- **Report** a post (⋯ on the post), a comment ("Report" under it), or a profile (⋯ on the profile). The reporter picks a reason and can add details. What they reported disappears for them right away. Everyone else still sees it until the team acts.

Signed-out visitors aren't affected, since everything they see is public.

## How it works

- `supabase/migrations/20261208140000_blocks_and_reports.sql`: the `user_blocks` and `content_reports` tables, `block_user`, `unblock_user`, `report_content`, and the read policies.
- The feed, comments, notifications and follow lists all read through security-invoker RPCs, so the **select policies** hide blocked and reported content everywhere at once. Each table's `anon` policy is unchanged; the `authenticated` one adds the block and report filters.
- Triggers on `follows` and `meal_comments` stop following or commenting across a block, including through `add_comment`.
- `report_content` allows 20 reports per person per day.

## Handling a report

Each new report is emailed to **jhuswec@gmail.com**. The email has a link and a copy of what was reported. To handle it:

1. In Supabase, open **Table Editor → content_reports**. Find the report number from the email.
2. Open the link and decide whether it breaks the rules.
3. If it does, remove it the same way users delete their own things:
   - **Post:** in **meals**, set `deleted_at` to now for that `meal_id`.
   - **Comment:** in **meal_comments**, set `deleted_at` to now for that `comment_id`.
   - **Profile:** edit the offending field in **profiles** (username, display name, bio or photo). For serious or repeated abuse, talk to the team about removing the account.
4. Set the report's `status` to `resolved` (acted on) or `dismissed` (no action needed).

Open reports, newest first (SQL editor):

```sql
select r.id, r.created_at, r.reason, r.details, r.meal_id, r.comment_id, r.profile_id, p.username as reporter
from content_reports r
join profiles p on p.id = r.reporter_id
where r.status = 'open'
order by r.created_at desc;
```

## Email setup

The report email uses the same Resend account and sender as friend invites (`RESEND_API_KEY`, `FRIEND_INVITE_FROM`). Set `SAFETY_REPORTS_EMAIL` to send reports somewhere other than jhuswec@gmail.com. Without these (e.g. on localhost) reports are still saved; only the email is skipped.

## Text filter

The database refuses blocked words in captions, custom titles, comments,
ranking notes, usernames, display names, majors and bios
(`supabase/migrations/20261227120000_text_filter.sql`), so every client gets
the same rule.

- **The words** are in `private.blocked_terms`, which nobody can read through
  the API. `npx tsx --env-file=.env.local scripts/seed-blocked-terms.ts --write`
  fills it from the `obscenity` list and the reserved names in
  `packages/core/src/name-rules.ts`, plus food words to allow ("fagioli",
  "negroni"). Until it's run, the filter lets everything through.
- **Matching:** terms that appear inside ordinary words match only as whole
  words ("class" passes); the rest match anywhere. Reserved names ("admin")
  apply to usernames and display names only.
- **Old content:** a field is checked only when its text changes, so old posts
  can still be deleted, re-ranked and edited.
- **Errors:** a refusal raises SQLSTATE `SK001`; actions show
  `BLOCKED_TEXT_MESSAGE` via `isBlockedText` (`lib/text-filter.ts`). A new
  account whose Google name is refused is named "diner…" instead.
- Spelling tricks ("b.a.d") and photos get through; reports are the backstop.
