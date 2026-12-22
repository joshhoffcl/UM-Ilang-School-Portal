-- Moderators, report escalation and teacher schedule conflicts.
-- 1) profiles.can_moderate marks the staff (administrators, guidance counsellors) who approve Lost and Found
--    submissions and handle escalated incident reports. It is granted in the Supabase dashboard.
-- 2) Lost and Found: only moderators approve or reject pending items (teachers still post and mark returned).
-- 3) Reports: new "Escalated" status for incident reports; once escalated, only moderators change it.
-- 4) Schedules: each row records its teacher's account, and a teacher cannot be booked twice at once.

-- ---------------------------------------------------------------------------
-- 1) Moderator flag
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists can_moderate boolean not null default false;

-- True when the signed-in user is a teacher with the moderator flag.
create or replace function public.is_moderator()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1 from public.profiles
        where id = auth.uid() and role = 'teacher' and can_moderate
    );
$$;

revoke all on function public.is_moderator() from public, anon;
grant execute on function public.is_moderator() to authenticated;

-- "profile self update" lets users edit their own row, so stop anyone granting themselves the flag.
-- Signed-in users may only change can_moderate when they are already a moderator; the dashboard and
-- SQL editor (no auth.uid()) can always set it. Students can never hold the flag.
create or replace function public.profiles_moderator_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if new.can_moderate is distinct from old.can_moderate
       and auth.uid() is not null
       and not public.is_moderator() then
        new.can_moderate := old.can_moderate;
    end if;
    if new.role <> 'teacher' then
        new.can_moderate := false;
    end if;
    return new;
end;
$$;

drop trigger if exists profiles_moderator_guard on public.profiles;
create trigger profiles_moderator_guard
    before update on public.profiles
    for each row execute function public.profiles_moderator_guard();

-- ---------------------------------------------------------------------------
-- 2) Lost and Found: approving or rejecting a pending item needs a moderator.
--    The existing "lost found review" policy (any teacher may update) stays, so teachers can still
--    mark items returned; this trigger narrows only the approval step.
-- ---------------------------------------------------------------------------
create or replace function public.lost_found_approval_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if old.status = 'pending'
       and new.status in ('approved', 'rejected')
       and auth.uid() is not null
       and not public.is_moderator() then
        raise exception 'Only approved staff can approve or reject items' using errcode = '42501';
    end if;
    return new;
end;
$$;

drop trigger if exists lost_found_approval_guard on public.lost_found;
create trigger lost_found_approval_guard
    before update on public.lost_found
    for each row execute function public.lost_found_approval_guard();

-- ---------------------------------------------------------------------------
-- 3) Reports: "Escalated" status, validated in update_report.
-- ---------------------------------------------------------------------------
alter table public.reports drop constraint if exists reports_status_check;
alter table public.reports add constraint reports_status_check
    check (status = any (array['New', 'In review', 'Escalated', 'Resolved', 'Dismissed']));

drop function if exists public.update_report(text, text, text);
create function public.update_report(p_id text, p_status text, p_response text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    current_row public.reports%rowtype;
begin
    if not public.is_teacher() then
        raise exception 'Only teachers can update reports' using errcode = '42501';
    end if;

    if p_status not in ('New', 'In review', 'Escalated', 'Resolved', 'Dismissed') then
        raise exception 'Unknown status: %', p_status using errcode = '22023';
    end if;

    select * into current_row from public.reports where id::text = p_id;
    if not found then
        raise exception 'Report not found' using errcode = 'P0002';
    end if;

    if p_status = 'Escalated' and current_row.kind = 'Suggestion' then
        raise exception 'Suggestions cannot be escalated' using errcode = '22023';
    end if;

    -- An escalated case belongs to the moderators; other teachers cannot change it.
    if current_row.status = 'Escalated' and not public.is_moderator() then
        raise exception 'This report was escalated to guidance staff' using errcode = '42501';
    end if;

    update public.reports
    set status = p_status, response = nullif(p_response, '')
    where id = current_row.id;
end;
$$;

revoke all on function public.update_report(text, text, text) from public, anon;
grant execute on function public.update_report(text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4) Schedules: teacher account and teacher conflict guard.
-- ---------------------------------------------------------------------------
alter table public.schedules add column if not exists teacher_id uuid references public.profiles(id) on delete set null;

-- Backfill from the stored name where exactly one teacher has that name.
update public.schedules s
set teacher_id = t.id
from (
    select min(id::text)::uuid as id, full_name
    from public.profiles
    where role = 'teacher'
    group by full_name
    having count(*) = 1
) t
where s.teacher_id is null and s.teacher_name = t.full_name;

create index if not exists schedules_teacher_day_idx on public.schedules (teacher_id, day);

-- Teachers for the schedule form's picker (profiles are otherwise private to their owner).
create or replace function public.teacher_directory()
returns table (id uuid, full_name text)
language sql
stable
security definer
set search_path = public
as $$
    select p.id, p.full_name
    from public.profiles p
    where p.role = 'teacher' and public.is_teacher()
    order by p.full_name;
$$;

revoke all on function public.teacher_directory() from public, anon;
grant execute on function public.teacher_directory() to authenticated;

-- A teacher cannot have two classes at overlapping times on the same day.
create or replace function public.schedules_teacher_conflict_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    clash public.schedules%rowtype;
begin
    if new.teacher_id is null then
        return new;
    end if;

    select * into clash
    from public.schedules
    where teacher_id = new.teacher_id
      and day = new.day
      and id <> new.id
      and start_time < new.end_time
      and new.start_time < end_time
    limit 1;

    if found then
        raise exception 'Teacher conflict: % already teaches % (%) from % to %',
            coalesce(new.teacher_name, 'This teacher'), clash.subject, clash.section,
            to_char(clash.start_time, 'HH12:MI AM'), to_char(clash.end_time, 'HH12:MI AM')
            using errcode = '23P01';
    end if;
    return new;
end;
$$;

drop trigger if exists schedules_teacher_conflict_guard on public.schedules;
create trigger schedules_teacher_conflict_guard
    before insert or update on public.schedules
    for each row execute function public.schedules_teacher_conflict_guard();
