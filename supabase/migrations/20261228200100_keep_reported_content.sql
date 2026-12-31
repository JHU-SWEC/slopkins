-- Reports outlive what they're about.
--
-- 20261223140000_keep_reports.sql kept the reports a deleted account had
-- sent. But meal_id, comment_id and profile_id still cascaded, so deleting an
-- account also erased every report about its posts, comments and profile, and
-- about other people's comments under its posts (they go with the post), open
-- ones included. Someone could delete their account to get away from a report.
--
-- Now each report keeps a copy of what was reported, taken by a trigger when
-- it's made: reported_kind, reported_user_id (whose it was), reported_username
-- and reported_body (a post's title and caption, a comment, or a profile's
-- display name, major and bio; never a photo, which goes with the account).
-- The links are set to null instead of taking the report with them. The
-- privacy policy (app/privacy/page.tsx) says so.

alter table public.content_reports
  add column reported_kind text check (reported_kind in ('meal', 'comment', 'profile')),
  add column reported_user_id uuid,
  add column reported_username text,
  add column reported_body text;

comment on column public.content_reports.reported_kind is 'What was reported, kept after it is deleted.';
comment on column public.content_reports.reported_user_id is 'Whose it was. No foreign key, so it stays after that account is deleted.';
comment on column public.content_reports.reported_username is 'Their username when it was reported.';
comment on column public.content_reports.reported_body is 'The reported text when it was reported.';

-- Security definer, so it reads the target whatever the reporter can see.
create function private.copy_reported_content()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.meal_id is not null then
    select 'meal', m.user_id, p.username, nullif(concat_ws(E'\n', m.custom_title, m.caption), '')
      into new.reported_kind, new.reported_user_id, new.reported_username, new.reported_body
      from public.meals m join public.profiles p on p.id = m.user_id
      where m.id = new.meal_id;
  elsif new.comment_id is not null then
    select 'comment', c.user_id, p.username, c.body
      into new.reported_kind, new.reported_user_id, new.reported_username, new.reported_body
      from public.meal_comments c join public.profiles p on p.id = c.user_id
      where c.id = new.comment_id;
  elsif new.profile_id is not null then
    select 'profile', p.id, p.username, nullif(concat_ws(E'\n', p.display_name, p.major, p.bio), '')
      into new.reported_kind, new.reported_user_id, new.reported_username, new.reported_body
      from public.profiles p
      where p.id = new.profile_id;
  end if;
  return new;
end;
$$;
revoke all on function private.copy_reported_content() from public, anon, authenticated;

create trigger content_reports_copy_reported_content
  before insert on public.content_reports
  for each row execute function private.copy_reported_content();

-- Reports already made, while every target still exists (they all cascaded).
update public.content_reports r
set reported_kind = 'meal', reported_user_id = m.user_id, reported_username = p.username,
    reported_body = nullif(concat_ws(E'\n', m.custom_title, m.caption), '')
from public.meals m join public.profiles p on p.id = m.user_id
where r.meal_id = m.id;

update public.content_reports r
set reported_kind = 'comment', reported_user_id = c.user_id, reported_username = p.username, reported_body = c.body
from public.meal_comments c join public.profiles p on p.id = c.user_id
where r.comment_id = c.id;

update public.content_reports r
set reported_kind = 'profile', reported_user_id = p.id, reported_username = p.username,
    reported_body = nullif(concat_ws(E'\n', p.display_name, p.major, p.bio), '')
from public.profiles p
where r.profile_id = p.id;

alter table public.content_reports
  alter column reported_kind set not null,
  alter column reported_user_id set not null;

-- Was exactly one of meal_id, comment_id, profile_id. Now the one its kind
-- names, or none once that's been deleted.
alter table public.content_reports
  drop constraint content_reports_check,
  add constraint content_reports_target_check check (
    case reported_kind
      when 'meal' then comment_id is null and profile_id is null
      when 'comment' then meal_id is null and profile_id is null
      when 'profile' then meal_id is null and comment_id is null
    end
  );

-- Reports about one person, a deleted account included (repeat abuse).
create index content_reports_reported_user_idx on public.content_reports (reported_user_id, created_at);

alter table public.content_reports
  drop constraint content_reports_meal_id_fkey,
  add constraint content_reports_meal_id_fkey
    foreign key (meal_id) references public.meals (id) on delete set null,
  drop constraint content_reports_comment_id_fkey,
  add constraint content_reports_comment_id_fkey
    foreign key (comment_id) references public.meal_comments (id) on delete set null,
  drop constraint content_reports_profile_id_fkey,
  add constraint content_reports_profile_id_fkey
    foreign key (profile_id) references public.profiles (id) on delete set null;
