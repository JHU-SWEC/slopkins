-- Deleting an account used to erase the reports that person had sent about
-- other people. Keep them, without the name.
alter table public.content_reports alter column reporter_id drop not null;
alter table public.content_reports
  drop constraint content_reports_reporter_id_fkey,
  add constraint content_reports_reporter_id_fkey
    foreign key (reporter_id) references public.profiles (id) on delete set null;
