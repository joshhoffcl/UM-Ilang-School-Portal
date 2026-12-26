-- System notices to several chosen people.
--
-- An administrator can send one notice to the people they pick, not only to everyone, a role or one account.
-- No table or existing row changes: each recipient still gets their own row in public.notifications.
--
--  1) p_users: with p_audience 'person' the notice goes to these accounts. p_user (one account) keeps working, so a
--     page that was open before this update can still send.
--  2) One call reaches everyone chosen or, if anything fails, no one. An account listed twice gets one notice.
--  3) p_id names the notice. Sending the same one again, as after a lost connection, delivers and logs nothing twice.
--  4) The activity log now records who sent each notice, when, its title and who it went to.

-- Dropped first: with a longer parameter list, "create or replace" would leave the old function beside the new one.
drop function if exists public.admin_broadcast(text, text, text, uuid);
create or replace function public.admin_broadcast(
    p_title text, p_message text, p_audience text, p_user uuid default null, p_users uuid[] default null, p_id uuid default null
)
returns integer language plpgsql security definer set search_path = public as $$
declare
    notice_id uuid := coalesce(p_id, gen_random_uuid());
    notice_key text := 'broadcast:' || notice_id;
    recipients uuid[];
    names text;
    n integer;
begin
    if not public.is_admin() then
        raise exception 'Only administrators can send system notices' using errcode = '42501';
    end if;
    if btrim(coalesce(p_title, '')) = '' or btrim(coalesce(p_message, '')) = '' then
        raise exception 'Enter a title and a message.' using errcode = '22023';
    end if;
    if p_audience not in ('all', 'teacher', 'student', 'person') then
        raise exception 'Unknown audience: %', p_audience using errcode = '22023';
    end if;

    select array_agg(id), string_agg(full_name, ', ' order by full_name) into recipients, names from public.profiles
    where case p_audience when 'all' then true when 'person' then id = any (coalesce(p_users, array[p_user])) else role = p_audience end;
    if recipients is null then
        raise exception 'Nobody matches that choice. Pick someone else.' using errcode = 'P0002';
    end if;

    -- A second copy of the same notice waits here until the first is saved, then finds it below.
    perform pg_advisory_xact_lock(hashtextextended(notice_key, 0));
    select count(*) into n from public.notifications where user_id = any (recipients) and dedupe_key = notice_key;
    if n > 0 then
        return n;
    end if;

    n := array_length(recipients, 1);
    perform public.notify_users(recipients, btrim(p_title), btrim(p_message), 'system', null, null, null, notice_key);
    perform public.log_activity('System notice sent',
        btrim(p_title) || ' · ' || n || case when n = 1 then ' person: ' else ' people: ' end
            || case p_audience when 'all' then 'everyone' when 'teacher' then 'all teachers' when 'student' then 'all students' else names end,
        'Sent', null, 'notifications', notice_id);
    return n;
end;
$$;
revoke all on function public.admin_broadcast(text, text, text, uuid, uuid[], uuid) from public, anon;
grant execute on function public.admin_broadcast(text, text, text, uuid, uuid[], uuid) to authenticated;
