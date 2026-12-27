-- EduCentral: the Computer Laboratory as a room, and the Registrar, SAO and Cashier offices that open and close.
--  1) The Computer Laboratory joins the rooms, so the Campus Map, schedules, exams and events can use it. Nothing is
--     added when a record for it is already there under a similar name.
--  2) New table offices: one row for each office in the SAO Building, open or closed on its own. They start closed.
--     Everyone signed in can read them. Administrators, and teachers an administrator gave the new offices.manage
--     permission, can change whether one is open, and nothing else: no office can be added, renamed or removed.
--  3) admin_update_user() accepts offices.manage. perm_default() answers no for it, so nobody has it by default.
--  4) Opening or closing an office is written to the activity log, and reaches every open Campus Map at once.
-- No existing record is changed or removed, and running this twice changes nothing more.

-- ---------------------------------------------------------------------------
-- 1) Computer Laboratory
-- ---------------------------------------------------------------------------
-- The name is compared as areaRoom() in campus-map.js does it. The official layout draws it in one row with Bonifacio,
-- TLE Lab, Durian and Sci Lab, which are the North Wing here.
insert into public.rooms (name, building)
select 'Computer Laboratory', 'North Wing'
where not exists (
    select 1 from public.rooms where regexp_replace(lower(name), '[^a-z0-9]', '', 'g') like '%computerlab%'
);

-- ---------------------------------------------------------------------------
-- 2) Offices
-- ---------------------------------------------------------------------------
create table if not exists public.offices (
    id uuid primary key default gen_random_uuid(),
    building text not null,
    name text not null,
    position smallint not null,
    is_open boolean not null default false,
    unique (building, name)
);

insert into public.offices (building, name, position) values
    ('SAO Building', 'Registrar', 1),
    ('SAO Building', 'SAO', 2),
    ('SAO Building', 'Cashier', 3)
on conflict (building, name) do nothing;

alter table public.offices enable row level security;
revoke all on public.offices from public, anon, authenticated;
grant select, update (is_open) on public.offices to authenticated;

drop policy if exists "offices read" on public.offices;
create policy "offices read" on public.offices for select to authenticated using (true);

drop policy if exists "offices open or close" on public.offices;
create policy "offices open or close" on public.offices for update to authenticated
    using (public.is_teacher() and public.has_perm('offices.manage'))
    with check (public.is_teacher() and public.has_perm('offices.manage'));

-- ---------------------------------------------------------------------------
-- 3) The offices.manage permission
-- ---------------------------------------------------------------------------
-- As in 20261225, with offices.manage added to the permissions it accepts.
create or replace function public.admin_update_user(
    p_id uuid, p_full_name text, p_title text, p_section text, p_student_id text,
    p_permissions jsonb, p_is_admin boolean, p_can_moderate boolean
)
returns void language plpgsql security definer set search_path = public as $$
declare
    target public.profiles%rowtype;
    k text;
begin
    if not public.is_admin() then
        raise exception 'Only administrators can edit accounts' using errcode = '42501';
    end if;

    select * into target from public.profiles where id = p_id;
    if not found then
        raise exception 'Account not found' using errcode = 'P0002';
    end if;

    if btrim(coalesce(p_full_name, '')) = '' or char_length(p_full_name) > 120 then
        raise exception 'Enter a name of up to 120 characters.' using errcode = '22023';
    end if;
    if char_length(coalesce(p_title, '')) > 80 then
        raise exception 'Titles can be up to 80 characters.' using errcode = '22023';
    end if;
    if jsonb_typeof(coalesce(p_permissions, '{}'::jsonb)) <> 'object' then
        raise exception 'Permissions must be an object.' using errcode = '22023';
    end if;
    for k in select jsonb_object_keys(coalesce(p_permissions, '{}'::jsonb)) loop
        if k not in ('announcements.post', 'announcements.school', 'classes.access', 'events.manage', 'lost_found.post',
                     'lost_found.review', 'offices.manage', 'reports.submit', 'reports.review', 'schedules.manage',
                     'schedule_changes.post', 'students.manage', 'tutoring.post', 'tutoring.review') then
            raise exception 'Unknown permission: %', k using errcode = '22023';
        end if;
        if jsonb_typeof(p_permissions -> k) <> 'boolean' then
            raise exception 'Permission % must be true or false.', k using errcode = '22023';
        end if;
    end loop;
    if p_id = auth.uid() and coalesce(p_is_admin, false) is distinct from target.is_admin then
        raise exception 'You cannot change your own administrator access.' using errcode = '42501';
    end if;
    if target.role <> 'teacher' and (coalesce(p_is_admin, false) or coalesce(p_can_moderate, false)) then
        raise exception 'Only teacher accounts can be administrators or moderators.' using errcode = '22023';
    end if;

    update public.profiles set
        full_name = btrim(p_full_name),
        title = nullif(btrim(coalesce(p_title, '')), ''),
        section = case when target.role = 'student' then nullif(btrim(coalesce(p_section, '')), '') else section end,
        student_id = case when target.role = 'student' then nullif(btrim(coalesce(p_student_id, '')), '') else student_id end,
        -- Teachers can always send reports, so that key is not kept for them.
        permissions = case when target.role = 'teacher' then coalesce(p_permissions, '{}'::jsonb) - 'reports.submit'
                           else coalesce(p_permissions, '{}'::jsonb) end,
        is_admin = coalesce(p_is_admin, false),
        can_moderate = coalesce(p_can_moderate, false)
    where id = p_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4) Activity log and live updates
-- ---------------------------------------------------------------------------
create or replace function public.log_office()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    perform public.log_activity(case when new.is_open then 'Office opened' else 'Office closed' end,
        new.name || ' · ' || new.building, case when new.is_open then 'Open' else 'Closed' end, null, 'offices', new.id);
    return null;
end;
$$;

revoke all on function public.log_office() from public, anon, authenticated;

drop trigger if exists log_office on public.offices;
create trigger log_office after update on public.offices
    for each row when (old.is_open is distinct from new.is_open) execute function public.log_office();

do $$
begin
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
       and not exists (select 1 from pg_publication_tables
                       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'offices') then
        alter publication supabase_realtime add table public.offices;
    end if;
end $$;
