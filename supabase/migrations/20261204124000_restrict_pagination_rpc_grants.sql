-- Supabase can grant EXECUTE directly to anon on functions in public.
-- Revoking it from PUBLIC alone does not remove that direct grant.
revoke execute on function public.get_feed_page(timestamptz, bigint) from anon, public;
revoke execute on function public.get_comments_page(bigint, timestamptz, bigint) from anon, public;
revoke execute on function public.get_activity_state() from anon, public;
revoke execute on function public.get_activity_page(timestamptz, timestamptz, text, text, boolean) from anon, public;
revoke execute on function public.count_activity_events(timestamptz, timestamptz) from anon, public;
revoke execute on function public.acknowledge_activity_page(uuid, timestamptz, timestamptz) from anon, public;
revoke execute on function public.mark_activity_seen() from anon, public;

revoke execute on function list_reads.activity_timestamp(timestamptz) from anon, public;
revoke execute on function list_reads.activity_events(timestamptz) from anon, public;
revoke execute on function list_reads.acknowledge_activity(uuid, timestamptz, timestamptz) from anon, public;
