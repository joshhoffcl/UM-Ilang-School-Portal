-- Comprehensive revision: class management badges, attachments, schedule categories, sharing, report privacy.
--
--  1) Permissions: tutoring.review is new; teachers no longer review reports by default.
--  2) Attachments: images and files on announcements, assignments and schedule changes, in a private bucket.
--  3) Schedule changes: a time change can be a titled notice for everyone, Junior High or Senior High.
--  4) Schedule categories: one is active; the map, room checks and everyone's schedule use only that one.
--  5) Reports: sent to one person, to all administrators, or to the staff who review reports. Only they read it.
--  6) Students move between sections by class, and their class membership moves with them.
--  7) Flashcards: share with people or whole sections; folders with colors.
--  8) Tutoring: only accounts with tutoring.review approve or reject.
--  9) Notifications for events, submissions, scores, class roles, tutoring and shared sets; notices of removed
--     things go away with them.
-- 10) Activity log: the rest of Class Management, schedule changes, deleted reports; administrators can clear it.
-- 11) A system notice can go to one person.

-- ---------------------------------------------------------------------------
-- 1) Permissions
-- ---------------------------------------------------------------------------
-- Keep in step with PERMISSIONS in logic.js (tests/logic.test.js compares them).
create or replace function public.perm_default(p_role text, p_key text)
returns boolean language sql immutable set search_path = public as $$
    select case
        when p_role = 'teacher' then p_key = any (array[
            'announcements.post', 'announcements.school', 'classes.access', 'events.manage', 'lost_found.post',
            'reports.submit', 'schedules.manage', 'schedule_changes.post', 'students.manage', 'tutoring.post'])
        when p_role = 'student' then p_key = any (array[
            'classes.access', 'lost_found.post', 'reports.submit', 'tutoring.post'])
        else false
    end;
$$;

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
                     'lost_found.review', 'reports.submit', 'reports.review', 'schedules.manage', 'schedule_changes.post',
                     'students.manage', 'tutoring.post', 'tutoring.review') then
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
-- 2) Attachments
-- ---------------------------------------------------------------------------
-- A list of { path, name, type, size }; the files are in the private post-files bucket.
alter table public.announcements add column if not exists attachments jsonb not null default '[]';
alter table public.assignments add column if not exists attachments jsonb not null default '[]';
alter table public.schedule_changes add column if not exists attachments jsonb not null default '[]';

-- A post may only list files its editor uploaded, or files it already had. Otherwise listing someone else's
-- path would make that file readable to the post's audience.
create or replace function public.attachments_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    kept jsonb := case when tg_op = 'UPDATE' then old.attachments else '[]'::jsonb end;
    f jsonb;
begin
    if new.attachments is not distinct from kept then
        return new;
    end if;
    if jsonb_typeof(new.attachments) <> 'array' then
        raise exception 'Attachments must be a list.' using errcode = '22023';
    end if;
    if jsonb_array_length(new.attachments) > 10 then
        raise exception 'A post can have up to 10 files.' using errcode = '22023';
    end if;
    for f in select * from jsonb_array_elements(new.attachments) loop
        if coalesce(f ->> 'path', '') = '' or char_length(coalesce(f ->> 'name', '')) not between 1 and 200 then
            raise exception 'A file is missing its name.' using errcode = '22023';
        end if;
        if auth.uid() is not null and split_part(f ->> 'path', '/', 1) <> auth.uid()::text
           and not kept @> jsonb_build_array(jsonb_build_object('path', f ->> 'path')) then
            raise exception 'You can only attach files you uploaded.' using errcode = '22023';
        end if;
    end loop;
    return new;
end;
$$;

do $$
declare
    t text;
begin
    foreach t in array array['announcements', 'assignments', 'schedule_changes'] loop
        execute format('create index if not exists %I on public.%I using gin (attachments jsonb_path_ops)', t || '_attachments', t);
        execute format('drop trigger if exists attachments_guard on public.%I', t);
        execute format('create trigger attachments_guard before insert or update of attachments on public.%I
                        for each row execute function public.attachments_guard()', t);
    end loop;
end;
$$;

-- Runs as the reader on purpose: a file can be opened exactly when a post that lists it can be read.
create or replace function public.post_file_visible(p_path text)
returns boolean language sql stable set search_path = public as $$
    select exists (select 1 from announcements where attachments @> jsonb_build_array(jsonb_build_object('path', p_path)))
        or exists (select 1 from assignments where attachments @> jsonb_build_array(jsonb_build_object('path', p_path)))
        or exists (select 1 from schedule_changes where attachments @> jsonb_build_array(jsonb_build_object('path', p_path)));
$$;
revoke all on function public.post_file_visible(text) from public, anon;
grant execute on function public.post_file_visible(text) to authenticated;

-- Keep the types and the size in step with POST_FILE_TYPES and POST_FILE_MAX in post-files.js.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('post-files', 'post-files', false, 10485760, array[
    'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf', 'text/plain', 'text/csv',
    'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'])
on conflict (id) do update
    set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "post files read" on storage.objects;
create policy "post files read" on storage.objects for select to authenticated
    using (bucket_id = 'post-files'
           and ((storage.foldername(name))[1] = auth.uid()::text or public.post_file_visible(name)));
drop policy if exists "post files insert" on storage.objects;
create policy "post files insert" on storage.objects for insert to authenticated
    with check (bucket_id = 'post-files' and (storage.foldername(name))[1] = auth.uid()::text
                and (public.is_teacher() or public.has_perm('announcements.post') or public.has_perm('schedule_changes.post')));
drop policy if exists "post files delete" on storage.objects;
create policy "post files delete" on storage.objects for delete to authenticated
    using (bucket_id = 'post-files' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------------
-- 3) Schedule changes
-- ---------------------------------------------------------------------------
alter table public.schedule_changes add column if not exists title text;
alter table public.schedule_changes add column if not exists audience text not null default 'all';
alter table public.schedule_changes drop constraint if exists schedule_changes_audience_check;
alter table public.schedule_changes add constraint schedule_changes_audience_check check (audience in ('all', 'JHS', 'SHS'));
alter table public.schedule_changes drop constraint if exists schedule_changes_title_check;
alter table public.schedule_changes add constraint schedule_changes_title_check
    check (title is null or char_length(btrim(title)) between 1 and 140);

-- A time change is a titled notice, or (older rows) one class with its new times.
alter table public.schedule_changes drop constraint if exists schedule_changes_check1;
alter table public.schedule_changes drop constraint if exists schedule_changes_time_check;
alter table public.schedule_changes add constraint schedule_changes_time_check check (
    kind <> 'Time change' or title is not null
    or coalesce(schedule_id is not null and new_end > new_start, false)
);

drop policy if exists "changes read" on public.schedule_changes;
create policy "changes read" on public.schedule_changes for select to authenticated
    using (
        public.is_teacher()
        or (schedule_id is null and (section = public.my_section() or (section is null and public.sees_audience(audience))))
        or exists (select 1 from public.schedules s where s.id = schedule_id and s.section = public.my_section())
    );

-- The school level of the class named like a section. Internal.
create or replace function public.section_level(p_section text)
returns text language sql stable security definer set search_path = public as $$
    select c.school_level from public.classes c
    where lower(c.name) = lower(p_section) and c.school_level is not null
    order by c.created_at limit 1;
$$;
revoke all on function public.section_level(text) from public, anon, authenticated;

-- Everyone a school-wide post for an audience reaches: staff, and the students of that level. Internal.
create or replace function public.audience_users(p_audience text)
returns uuid[] language sql stable security definer set search_path = public as $$
    select array_agg(p.id) from public.profiles p
    where p_audience = 'all' or p.role <> 'student'
       or (select l.school_level from public.user_class_level(p.id) l) = p_audience;
$$;
revoke all on function public.audience_users(text) from public, anon, authenticated;

create or replace function public.notify_schedule_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    target_section text := new.section;
    recipients uuid[];
begin
    if target_section is null and new.schedule_id is not null then
        select section into target_section from public.schedules where id = new.schedule_id;
    end if;

    if target_section is null then
        recipients := public.audience_users(new.audience);
    else
        select array_agg(id) into recipients from public.profiles where role = 'student' and section = target_section;
    end if;

    perform public.notify_users(array_remove(recipients, new.created_by),
        coalesce(new.title, 'Schedule change: ' || lower(new.kind)),
        to_char(new.change_date, 'Dy, Mon FMDD') || coalesce(' · ' || new.reason, ''),
        'schedule', null, 'announcements', new.id, 'change:' || new.id);
    return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4) Schedule categories
-- ---------------------------------------------------------------------------
create table if not exists public.schedule_categories (
    id uuid primary key default gen_random_uuid(),
    name text not null check (char_length(btrim(name)) between 1 and 60),
    is_active boolean not null default false,
    created_at timestamptz not null default now()
);
create unique index if not exists schedule_categories_name on public.schedule_categories (lower(btrim(name)));
-- At most one active category, whatever the code does.
create unique index if not exists schedule_categories_one_active on public.schedule_categories (is_active) where is_active;

-- Fixed ids, so the column default below is a constant and existing schedules become Regular without a rewrite.
insert into public.schedule_categories (id, name, is_active)
select v.id::uuid, v.name, v.first
from (values ('5c4ed01e-0000-4000-8000-000000000001', 'Regular Class Schedule', true),
             ('5c4ed01e-0000-4000-8000-000000000002', 'Shortened Class Schedule', false),
             ('5c4ed01e-0000-4000-8000-000000000003', 'Examination Schedule', false),
             ('5c4ed01e-0000-4000-8000-000000000004', 'Special Event Schedule', false)) as v(id, name, first)
where not exists (select 1 from public.schedule_categories);

alter table public.schedule_categories enable row level security;
-- is_active is not in the grants: only activate_schedule_category changes it.
revoke all on public.schedule_categories from anon, authenticated;
grant select, delete on public.schedule_categories to authenticated;
grant insert (name), update (name) on public.schedule_categories to authenticated;
drop policy if exists "categories read" on public.schedule_categories;
create policy "categories read" on public.schedule_categories for select to authenticated using (true);
drop policy if exists "categories add" on public.schedule_categories;
create policy "categories add" on public.schedule_categories for insert to authenticated with check (public.is_admin());
drop policy if exists "categories rename" on public.schedule_categories;
create policy "categories rename" on public.schedule_categories for update to authenticated
    using (public.is_admin()) with check (public.is_admin());
drop policy if exists "categories delete" on public.schedule_categories;
create policy "categories delete" on public.schedule_categories for delete to authenticated
    using (public.is_admin() and not is_active);

alter table public.schedules add column if not exists category_id uuid not null
    default '5c4ed01e-0000-4000-8000-000000000001' references public.schedule_categories(id) on delete restrict;
create index if not exists schedules_category on public.schedules (category_id, day);

create or replace function public.activate_schedule_category(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
    chosen public.schedule_categories%rowtype;
    everyone uuid[];
begin
    if not public.is_admin() then
        raise exception 'Only administrators can change the active schedule' using errcode = '42501';
    end if;
    perform pg_advisory_xact_lock(hashtext('schedule_categories'));
    select * into chosen from public.schedule_categories where id = p_id;
    if not found then
        raise exception 'That category no longer exists.' using errcode = 'P0002';
    end if;
    if chosen.is_active then
        return;
    end if;
    update public.schedule_categories set is_active = false where is_active;
    update public.schedule_categories set is_active = true where id = p_id;
    perform public.log_activity('Schedule category activated', chosen.name, 'Active', null, 'schedule_categories', p_id);
    select array_agg(id) into everyone from public.profiles where id <> auth.uid();
    -- One key, so switching twice leaves each person one notice with the latest schedule.
    perform public.notify_users(everyone, 'Schedule in use: ' || chosen.name, 'Check your classes and rooms.',
        'schedule', null, 'my-schedule', null, 'schedule-active', true);
end;
$$;
revoke all on function public.activate_schedule_category(uuid) from public, anon;
grant execute on function public.activate_schedule_category(uuid) to authenticated;

-- The schedules in force now. Runs with the reader's own access to schedules.
create or replace view public.active_schedules with (security_invoker = true) as
    select s.* from public.schedules s
    join public.schedule_categories c on c.id = s.category_id
    where c.is_active;
revoke all on public.active_schedules from anon, authenticated;
grant select on public.active_schedules to authenticated;

-- Two categories are never active together, so clashes only count inside one category.
create or replace function public.schedules_teacher_conflict_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    clash public.schedules%rowtype;
begin
    perform pg_advisory_xact_lock(hashtext('schedules:' || new.day));

    if new.teacher_id is not null then
        select * into clash from public.schedules
        where category_id = new.category_id and teacher_id = new.teacher_id and day = new.day and id <> new.id
          and start_time < new.end_time and new.start_time < end_time
        limit 1;
        if found then
            raise exception 'The teacher already has an assigned class during this time (% for %, % to %). Please select another available time slot.',
                clash.subject, clash.section, to_char(clash.start_time, 'FMHH12:MI AM'), to_char(clash.end_time, 'FMHH12:MI AM')
                using errcode = '23P01';
        end if;
    end if;

    select * into clash from public.schedules
    where category_id = new.category_id and room_id = new.room_id and day = new.day and id <> new.id
      and start_time < new.end_time and new.start_time < end_time
    limit 1;
    if found then
        raise exception 'That room is already booked during this time (% for %, % to %). Please choose another room or time.',
            clash.subject, clash.section, to_char(clash.start_time, 'FMHH12:MI AM'), to_char(clash.end_time, 'FMHH12:MI AM')
            using errcode = '23P01';
    end if;

    select * into clash from public.schedules
    where category_id = new.category_id and lower(btrim(section)) = lower(btrim(new.section)) and day = new.day and id <> new.id
      and start_time < new.end_time and new.start_time < end_time
    limit 1;
    if found then
        raise exception 'Section % already has % during this time (% to %). Please select another time slot.',
            new.section, clash.subject, to_char(clash.start_time, 'FMHH12:MI AM'), to_char(clash.end_time, 'FMHH12:MI AM')
            using errcode = '23P01';
    end if;

    return new;
end;
$$;

-- As before, from the active category, and a suspension for one level frees only that level's classes.
create or replace function public.room_availability(p_date date, p_start time, p_end time)
returns table (room_id uuid, name text, building text, capacity integer, is_free boolean)
language sql stable security definer set search_path = public as $$
    with eff as (
        select s.id,
            coalesce(m.new_room_id, s.room_id) as room_id,
            coalesce(m.new_start, s.start_time) as st,
            coalesce(m.new_end, s.end_time) as en
        from active_schedules s
        left join lateral (
            select c.new_room_id, c.new_start, c.new_end
            from schedule_changes c
            where c.schedule_id = s.id
              and c.change_date = p_date
              and c.kind in ('Room change','Time change')
            order by c.created_at desc
            limit 1
        ) m on true
        where s.day = trim(to_char(p_date, 'Dy'))
          and not exists (
              select 1 from schedule_changes c
              where c.change_date = p_date
                and c.kind = 'Suspension'
                and (c.schedule_id = s.id
                     or (c.schedule_id is null and (c.section = s.section
                         or (c.section is null and (c.audience = 'all' or c.audience = section_level(s.section))))))
          )
    )
    select r.id, r.name, r.building, r.capacity,
        not exists (
            select 1 from eff e
            where e.room_id = r.id and e.st < p_end and e.en > p_start
        )
        and not exists (
            select 1 from exam_assignments x
            where x.room_id = r.id
              and x.exam_date = p_date
              and x.start_time < p_end and x.end_time > p_start
        )
        and not exists (
            select 1 from events v
            where v.room_id = r.id
              and v.event_date = p_date
              and v.start_time < p_end and v.end_time > p_start
        )
    from rooms r
    where is_teacher() or r.student_visible
    order by r.name;
$$;

-- ---------------------------------------------------------------------------
-- 5) Reports: private to the people they were sent to
-- ---------------------------------------------------------------------------
-- assigned_to set: that person alone. to_admins: every administrator. Neither: staff who review reports.
alter table public.reports add column if not exists to_admins boolean not null default false;
alter table public.reports drop constraint if exists reports_one_recipient;
alter table public.reports add constraint reports_one_recipient check (not (to_admins and assigned_to is not null));

-- Being an administrator or moderator never opens a report sent to someone else. The named person keeps reading it
-- even without reports.review, because nobody else can: otherwise it would be lost to everyone.
create or replace function public.report_visible(p_assigned uuid, p_to_admins boolean)
returns boolean language sql stable security definer set search_path = public as $$
    select case
        when p_assigned is not null then is_teacher() and p_assigned = auth.uid()
        when p_to_admins then is_admin()
        else is_moderator() or (is_teacher() and has_perm('reports.review'))
    end;
$$;
revoke all on function public.report_visible(uuid, boolean) from public, anon;
grant execute on function public.report_visible(uuid, boolean) to authenticated;

-- is_admin is new here, so the form can say who is an administrator.
drop function if exists public.report_recipients();
create function public.report_recipients()
returns table (id uuid, full_name text, title text, is_adviser boolean, is_admin boolean)
language sql stable security definer set search_path = public as $$
    select p.id, p.full_name, p.title,
           exists (select 1 from class_members m join classes c on c.id = m.class_id
                   where m.student_id = auth.uid() and c.owner_id = p.id),
           p.is_admin
    from profiles p
    where auth.uid() is not null and p.role = 'teacher' and p.id <> auth.uid() and perm_for(p.id, 'reports.review')
    order by 4 desc, p.full_name;
$$;
revoke all on function public.report_recipients() from public, anon;
grant execute on function public.report_recipients() to authenticated;

create or replace function public.report_list()
returns setof jsonb language sql stable security definer set search_path = public as $$
    select (to_jsonb(r) - 'submitted_by')
        || jsonb_build_object(
            'reporter_name', case when r.is_anonymous then null else p.full_name end,
            'assigned_name', t.full_name)
    from public.reports r
    left join public.profiles p on p.id = r.submitted_by
    left join public.profiles t on t.id = r.assigned_to
    where public.report_visible(r.assigned_to, r.to_admins)
    order by r.created_at desc;
$$;

create or replace function public.update_report(p_id text, p_status text, p_response text)
returns void language plpgsql security definer set search_path = public as $$
declare
    current_row public.reports%rowtype;
begin
    if p_status not in ('New', 'In review', 'Escalated', 'Resolved', 'Dismissed') then
        raise exception 'Unknown status: %', p_status using errcode = '22023';
    end if;

    select * into current_row from public.reports where id::text = p_id;
    if not found then
        raise exception 'Report not found' using errcode = 'P0002';
    end if;

    if not public.report_visible(current_row.assigned_to, current_row.to_admins) then
        raise exception 'You do not have permission to review this report' using errcode = '42501';
    end if;

    if p_status = 'Escalated' and current_row.kind = 'Suggestion' then
        raise exception 'Suggestions cannot be escalated' using errcode = '22023';
    end if;

    -- The named person is the only one who can read their report, so escalating must not lock them out of it.
    if current_row.status = 'Escalated' and current_row.assigned_to is null and not public.is_moderator() then
        raise exception 'This report was escalated to guidance staff' using errcode = '42501';
    end if;

    update public.reports
    set status = p_status, response = nullif(p_response, '')
    where id = current_row.id;
end;
$$;

-- The sender can take back their own report; staff can delete only closed ones. log_report keeps a record.
create or replace function public.delete_report(p_id text)
returns void language plpgsql security definer set search_path = public as $$
begin
    delete from public.reports
    where id::text = p_id
      and (submitted_by = auth.uid()
           or (status in ('Resolved', 'Dismissed') and public.report_visible(assigned_to, to_admins)));

    if not found then
        raise exception 'Report not found, not closed yet, or not yours to delete' using errcode = '42501';
    end if;
end;
$$;

create or replace function public.report_evidence_visible(p_path text)
returns boolean language sql stable security definer set search_path = public as $$
    select exists (select 1 from reports r
                   where r.evidence_path = p_path
                     and (r.submitted_by = auth.uid() or report_visible(r.assigned_to, r.to_admins)));
$$;

-- The old one-argument rule let every moderator and administrator read everything.
drop function if exists public.report_visible(uuid);

-- Everyone who can read the new report hears about it. Nothing about the sender is included.
create or replace function public.notify_report_sent()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    recipients uuid[];
begin
    if new.assigned_to is not null then
        recipients := array[new.assigned_to];
    else
        select array_agg(id) into recipients from public.profiles
        where role = 'teacher'
          and case when new.to_admins then is_admin else can_moderate or public.perm_for(id, 'reports.review') end;
    end if;
    perform public.notify_users(array_remove(recipients, new.submitted_by),
        case when new.assigned_to is not null then 'A ' || lower(new.kind) || ' was sent to you' else 'New ' || lower(new.kind) end,
        new.subject, 'report', null, 'reports', new.id, 'report-sent:' || new.id);
    return new;
end;
$$;

-- Only the kind is logged. The sender is not named when anonymous, or when the report is for one person's eyes.
create or replace function public.log_report()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    if tg_op = 'INSERT' then
        perform public.log_activity(new.kind || ' submitted', 'A ' || lower(new.kind) || ' was sent'
            || case when new.assigned_to is not null then ' to a chosen person.'
                    when new.to_admins then ' to the administrators.' else ' to school staff.' end,
            new.status, null, 'reports', new.id, new.is_anonymous or new.assigned_to is not null);
    elsif tg_op = 'DELETE' then
        perform public.log_activity(old.kind || ' deleted', 'A ' || lower(old.kind) || ' from '
            || to_char(old.created_at at time zone 'Asia/Manila', 'Mon FMDD, YYYY') || ' was deleted (' || lower(old.status) || ').',
            'Removed', null, 'reports', old.id,
            old.submitted_by = auth.uid() and (old.is_anonymous or old.assigned_to is not null));
    elsif new.status is distinct from old.status then
        perform public.log_activity(old.kind || ' reviewed', 'Status changed from ' || old.status || ' to ' || new.status || '.',
            new.status, null, 'reports', new.id);
    end if;
    return null;
end;
$$;
drop trigger if exists log_report on public.reports;
create trigger log_report after insert or update or delete on public.reports
    for each row execute function public.log_report();

-- ---------------------------------------------------------------------------
-- 6) Moving a student to another section
-- ---------------------------------------------------------------------------
-- Every class is a section, with or without a level (accounts are still generated only for classes with one).
create or replace function public.section_options()
returns table (class_id uuid, name text, school_level text, grade_level smallint, strand text)
language sql stable security definer set search_path = public as $$
    select c.id, c.name, c.school_level, c.grade_level, c.strand
    from public.classes c
    where public.is_admin() or public.is_teacher()
    order by c.grade_level nulls last, c.name;
$$;

-- Section and class membership change together. Attendance, submissions and scores stay with the old class.
create or replace function public.move_student(p_user uuid, p_class uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
    target public.classes%rowtype;
begin
    if not public.is_teacher() or not public.has_perm('students.manage') then
        raise exception 'You do not have permission to move students' using errcode = '42501';
    end if;
    select * into target from public.classes where id = p_class;
    if not found then
        raise exception 'That section no longer exists.' using errcode = 'P0002';
    end if;
    perform 1 from public.profiles where id = p_user and role = 'student' for update;
    if not found then
        raise exception 'Student not found' using errcode = 'P0002';
    end if;

    delete from public.class_members where student_id = p_user and class_id <> p_class;
    insert into public.class_members (class_id, student_id) values (p_class, p_user) on conflict do nothing;
    update public.profiles set section = target.name where id = p_user;
    perform public.notify_users(array[p_user], 'You were moved to ' || target.name, 'Your classes and schedule now follow this section.',
        'system', null, null, null, 'moved:' || gen_random_uuid());
end;
$$;
revoke all on function public.move_student(uuid, uuid) from public, anon;
grant execute on function public.move_student(uuid, uuid) to authenticated;

-- It took any typed text, left the class membership behind and did not check students.manage.
drop function if exists public.set_student_section(uuid, text);

-- ---------------------------------------------------------------------------
-- 7) Flashcards: sharing with people and sections, and folders
-- ---------------------------------------------------------------------------
create table if not exists public.study_shares (
    id uuid primary key default gen_random_uuid(),
    set_id uuid not null references public.study_sets(id) on delete cascade,
    user_id uuid references public.profiles(id) on delete cascade,
    class_id uuid references public.classes(id) on delete cascade,
    created_at timestamptz not null default now(),
    check (num_nonnulls(user_id, class_id) = 1),
    unique nulls not distinct (set_id, user_id, class_id)
);
create index if not exists study_shares_user on public.study_shares (user_id);
create index if not exists study_shares_class on public.study_shares (class_id);

alter table public.study_shares enable row level security;
-- Written only by share_study_set.
revoke all on public.study_shares from anon, authenticated;
grant select on public.study_shares to authenticated;
drop policy if exists "study shares owner read" on public.study_shares;
create policy "study shares owner read" on public.study_shares for select to authenticated
    using (exists (select 1 from public.study_sets s where s.id = set_id and s.user_id = auth.uid()));

-- A section share follows its members: joining gives access, leaving ends it. Internal.
create or replace function public.study_shared_with(p_set uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
    select exists (select 1 from public.study_shares h
                   where h.set_id = p_set
                     and (h.user_id = p_user
                          or h.class_id in (select m.class_id from public.class_members m where m.student_id = p_user)));
$$;
revoke all on function public.study_shared_with(uuid, uuid) from public, anon, authenticated;

create or replace function public.study_shared_with_me(p_set uuid)
returns boolean language sql stable security definer set search_path = public as $$
    select public.study_shared_with(p_set, auth.uid());
$$;
revoke all on function public.study_shared_with_me(uuid) from public, anon;
grant execute on function public.study_shared_with_me(uuid) to authenticated;

drop policy if exists "study sets sent read" on public.study_sets;
create policy "study sets sent read" on public.study_sets for select to authenticated
    using (public.study_shared_with_me(id));

-- Who the signed-in user may share with. Staff: every account, and the classes they teach (administrators: all).
-- Students: their classmates, their class's teachers, and their own class.
create or replace function public.study_share_targets()
returns table (kind text, id uuid, name text, detail text)
language sql stable security definer set search_path = public as $$
    select 'section', c.id, c.name, coalesce('Grade ' || c.grade_level, '')
    from public.classes c
    where public.is_admin() or public.is_class_teacher(c.id) or public.is_class_member(c.id)
    union all
    select 'person', p.id, p.full_name, case when p.role = 'teacher' then 'Teacher' else coalesce(p.section, 'Student') end
    from public.profiles p
    where p.id <> auth.uid()
      and (public.is_teacher()
           or exists (select 1 from public.class_members m
                      where m.student_id = auth.uid() and public.is_class_member(m.class_id)
                        and p.id in (select public.class_audience(m.class_id))))
    order by 1 desc, 3;
$$;
revoke all on function public.study_share_targets() from public, anon;
grant execute on function public.study_share_targets() to authenticated;

-- Replaces the whole list of people and sections one set is shared with. Only newly added ones are notified.
create or replace function public.share_study_set(p_set uuid, p_users uuid[], p_classes uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare
    the_set public.study_sets%rowtype;
    before uuid[];
    after uuid[];
begin
    select * into the_set from public.study_sets where id = p_set and user_id = auth.uid() for update;
    if not found then
        raise exception 'Only the owner can share this study set' using errcode = '42501';
    end if;
    -- Someone already on the list may stay on it after leaving the sender's class.
    if exists (select unnest(p_users) except (select t.id from public.study_share_targets() t where t.kind = 'person'
                                              union select h.user_id from public.study_shares h where h.set_id = p_set))
       or exists (select unnest(p_classes) except (select t.id from public.study_share_targets() t where t.kind = 'section'
                                                   union select h.class_id from public.study_shares h where h.set_id = p_set)) then
        raise exception 'You cannot share with one of the people or sections you chose.' using errcode = '42501';
    end if;

    select array_agg(p.id) into before from public.profiles p where public.study_shared_with(p_set, p.id);
    delete from public.study_shares
    where set_id = p_set and not (coalesce(user_id = any (p_users), false) or coalesce(class_id = any (p_classes), false));
    insert into public.study_shares (set_id, user_id) select distinct p_set, u from unnest(p_users) u where u is not null on conflict do nothing;
    insert into public.study_shares (set_id, class_id) select distinct p_set, c from unnest(p_classes) c where c is not null on conflict do nothing;

    select array_agg(p.id) into after from public.profiles p where p.id <> auth.uid() and public.study_shared_with(p_set, p.id);
    delete from public.notifications where ref_id = p_set and type = 'study' and not user_id = any (coalesce(after, '{}'));
    perform public.notify_users(array(select unnest(after) except select unnest(before)),
        'A study set was shared with you',
        the_set.title || ' · from ' || coalesce((select full_name from public.profiles where id = auth.uid()), 'someone at school'),
        'study', null, 'study', p_set, 'study-share:' || p_set);
end;
$$;
revoke all on function public.share_study_set(uuid, uuid[], uuid[]) from public, anon;
grant execute on function public.share_study_set(uuid, uuid[], uuid[]) to authenticated;

create table if not exists public.study_folders (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
    name text not null check (char_length(btrim(name)) between 1 and 60),
    color text not null default '#2f6fde' check (color ~ '^#[0-9a-f]{6}$'),
    created_at timestamptz not null default now()
);
create index if not exists study_folders_user on public.study_folders (user_id);

-- Each person files a set in at most one of their own folders; a shared set is filed only for the person who did it.
create table if not exists public.study_folder_sets (
    user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
    set_id uuid not null references public.study_sets(id) on delete cascade,
    folder_id uuid not null references public.study_folders(id) on delete cascade,
    primary key (user_id, set_id)
);
create index if not exists study_folder_sets_folder on public.study_folder_sets (folder_id);

alter table public.study_folders enable row level security;
alter table public.study_folder_sets enable row level security;
revoke all on public.study_folders, public.study_folder_sets from anon;
grant select, insert, update, delete on public.study_folders, public.study_folder_sets to authenticated;
drop policy if exists "folders own" on public.study_folders;
create policy "folders own" on public.study_folders for all to authenticated
    using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "folder sets own" on public.study_folder_sets;
create policy "folder sets own" on public.study_folder_sets for all to authenticated
    using (user_id = auth.uid())
    with check (user_id = auth.uid()
                and exists (select 1 from public.study_folders f where f.id = folder_id and f.user_id = auth.uid())
                and exists (select 1 from public.study_sets s where s.id = set_id));

-- ---------------------------------------------------------------------------
-- 8) Tutoring approvals
-- ---------------------------------------------------------------------------
create or replace function public.can_review_tutors()
returns boolean language sql stable security definer set search_path = public as $$
    select public.is_teacher() and public.has_perm('tutoring.review');
$$;
revoke all on function public.can_review_tutors() from public, anon;
grant execute on function public.can_review_tutors() to authenticated;

create or replace function public.tutoring_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    me public.profiles%rowtype;
begin
    select * into me from public.profiles where id = auth.uid();

    if tg_op = 'INSERT' then
        new.tutor_id := auth.uid();
        new.tutor_name := coalesce(me.full_name, '');
        new.tutor_role := coalesce(me.role, 'student');
        if not public.can_review_tutors() then
            new.status := 'pending';
        end if;
    else
        new.tutor_id := old.tutor_id;
        new.tutor_name := old.tutor_name;
        new.tutor_role := old.tutor_role;
        new.created_at := old.created_at;
        if not public.can_review_tutors() then
            new.status := old.status;
        end if;
    end if;

    return new;
end;
$$;

drop policy if exists "tutoring read" on public.tutoring_listings;
create policy "tutoring read" on public.tutoring_listings for select to authenticated
    using (status = 'approved' or tutor_id = auth.uid() or public.can_review_tutors());
drop policy if exists "tutoring update" on public.tutoring_listings;
-- A teacher can still mark their own session full; the guard above keeps its status as it was.
create policy "tutoring update" on public.tutoring_listings for update to authenticated
    using (public.can_review_tutors() or (tutor_id = auth.uid() and public.is_teacher()))
    with check (public.can_review_tutors() or (tutor_id = auth.uid() and public.is_teacher()));
drop policy if exists "tutoring delete" on public.tutoring_listings;
create policy "tutoring delete" on public.tutoring_listings for delete to authenticated
    using (public.can_review_tutors() or (tutor_id = auth.uid() and (status <> 'approved' or public.is_teacher())));

-- ---------------------------------------------------------------------------
-- 9) Notifications
-- ---------------------------------------------------------------------------
-- type and dedupe_key decide which badge a notice counts toward: noticeKeys in logic.js reads them.

-- One notice per event and person; a change to the event makes that same notice unread again.
create or replace function public.notify_event()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    recipients uuid[];
begin
    if tg_op = 'UPDATE' and (new.title, new.event_date, new.start_time, new.end_time, new.location, new.room_id, new.details, new.audience)
        is not distinct from (old.title, old.event_date, old.start_time, old.end_time, old.location, old.room_id, old.details, old.audience) then
        return new;
    end if;
    if new.event_date < (now() at time zone 'Asia/Manila')::date then
        return new;
    end if;
    recipients := array_remove(public.audience_users(new.audience), coalesce(auth.uid(), new.created_by));
    if tg_op = 'UPDATE' then
        delete from public.notifications where ref_id = new.id and type = 'event' and not user_id = any (coalesce(recipients, '{}'));
    end if;
    perform public.notify_users(recipients, case when tg_op = 'INSERT' then 'New event' else 'Event updated' end,
        new.title || ' · ' || to_char(new.event_date, 'Mon FMDD, YYYY') || coalesce(' at ' || to_char(new.start_time, 'FMHH12:MI AM'), ''),
        'event', null, 'calendar', new.id, 'event:' || new.id, true);
    return new;
end;
$$;
drop trigger if exists notify_event on public.events;
create trigger notify_event after insert or update on public.events
    for each row execute function public.notify_event();

-- A student submitted: one notice per assignment for its teacher, with the running count.
create or replace function public.notify_submission()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    a public.assignments%rowtype;
    recipients uuid[];
    n integer;
begin
    if new.completed_at is null or (tg_op = 'UPDATE' and old.completed_at is not null) then
        return new;
    end if;
    select * into a from public.assignments where id = new.assignment_id;
    -- The teacher who posted it and the subject's teacher; the class owner when a student posted it.
    select array_agg(p.id) into recipients from public.profiles p
    where p.role = 'teacher' and p.id in (a.created_by, (select s.teacher_id from public.subjects s where s.id = a.subject_id));
    if recipients is null then
        select array[c.owner_id] into recipients from public.classes c where c.id = a.class_id;
    end if;
    select count(*) into n from public.assignment_completions c
    join public.class_members m on m.class_id = a.class_id and m.student_id = c.student_id
    where c.assignment_id = a.id and c.completed_at is not null;
    perform public.notify_users(recipients, 'New submission', a.title || ' · ' || n || ' submitted',
        'submission', a.class_id, 'classes', a.id, 'submission:' || a.id, true);
    return new;
end;
$$;
drop trigger if exists notify_submission on public.assignment_completions;
create trigger notify_submission after insert or update on public.assignment_completions
    for each row execute function public.notify_submission();

create or replace function public.notify_score()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    a public.assignments%rowtype;
begin
    if tg_op = 'UPDATE' and new.score is not distinct from old.score then
        return new;
    end if;
    select * into a from public.assignments where id = new.assignment_id;
    perform public.notify_users(array[new.student_id], 'Score posted', a.title || ' · ' || new.score || ' out of ' || a.points,
        'score', a.class_id, 'classes', a.id, 'score:' || a.id, true);
    return new;
end;
$$;
drop trigger if exists notify_score on public.assignment_scores;
create trigger notify_score after insert or update on public.assignment_scores
    for each row execute function public.notify_score();

create or replace function public.notify_officer()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    if new.is_officer and (new.is_officer, new.officer_title, new.can_attendance)
        is distinct from (old.is_officer, old.officer_title, old.can_attendance) then
        perform public.notify_users(array[new.student_id], 'You are a class officer',
            coalesce(nullif(new.officer_title, '') || ' of ', '') || public.class_label(new.class_id),
            'officer', new.class_id, 'classes', null, 'officer:' || new.class_id, true);
    end if;
    return new;
end;
$$;
drop trigger if exists notify_officer on public.class_members;
create trigger notify_officer after update on public.class_members
    for each row execute function public.notify_officer();

create or replace function public.notify_co_teacher()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    if new.teacher_id is distinct from auth.uid() then
        perform public.notify_users(array[new.teacher_id], 'You were added to a class', public.class_label(new.class_id),
            'co-teacher', new.class_id, 'classes', null, 'co-teacher:' || new.class_id, true);
    end if;
    return new;
end;
$$;
drop trigger if exists notify_co_teacher on public.class_teachers;
create trigger notify_co_teacher after insert on public.class_teachers
    for each row execute function public.notify_co_teacher();

create or replace function public.notify_tutoring()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    recipients uuid[];
    label text := new.subject || ': ' || new.topic;
begin
    if tg_op = 'INSERT' and new.status = 'pending' then
        select array_agg(id) into recipients from public.profiles
        where role = 'teacher' and id <> new.tutor_id and public.perm_for(id, 'tutoring.review');
        perform public.notify_users(recipients, 'Tutoring offer to review', label || ' · ' || new.tutor_name,
            'tutoring', null, 'tutoring', new.id, 'tutor-review:' || new.id);
    end if;
    if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
        select array_agg(id) into recipients from public.profiles where role = 'student' and id <> new.tutor_id;
        perform public.notify_users(recipients, 'New tutoring offer', label || ' · ' || new.tutor_name,
            'tutoring', null, 'tutoring', new.id, 'tutor:' || new.id);
    end if;
    if tg_op = 'UPDATE' and new.status is distinct from old.status then
        perform public.notify_users(array_remove(array[new.tutor_id], auth.uid()), 'Your tutoring offer was ' || new.status, label,
            'tutoring', null, 'tutoring', new.id, 'tutor-status:' || new.id, true);
    end if;
    return new;
end;
$$;
drop trigger if exists notify_tutoring on public.tutoring_listings;
create trigger notify_tutoring after insert or update on public.tutoring_listings
    for each row execute function public.notify_tutoring();

-- Once one reviewer decides, the others have nothing left to review.
create or replace function public.close_review_notices()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    delete from public.notifications where ref_id = new.id and dedupe_key in ('lf-review:' || new.id, 'tutor-review:' || new.id);
    return new;
end;
$$;
drop trigger if exists close_review_notices on public.lost_found;
create trigger close_review_notices after update on public.lost_found
    for each row when (old.status = 'pending' and new.status <> 'pending') execute function public.close_review_notices();
drop trigger if exists close_review_notices on public.tutoring_listings;
create trigger close_review_notices after update on public.tutoring_listings
    for each row when (old.status = 'pending' and new.status <> 'pending') execute function public.close_review_notices();

-- A badge clears when its content is opened, so content that is gone must take its notices along.
create index if not exists notifications_ref on public.notifications (ref_id) where ref_id is not null;
create or replace function public.drop_notices()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    delete from public.notifications where ref_id = old.id;
    return null;
end;
$$;
do $$
declare
    t text;
begin
    foreach t in array array['events', 'announcements', 'assignments', 'schedule_changes', 'lost_found', 'tutoring_listings', 'study_sets', 'reports'] loop
        execute format('drop trigger if exists drop_notices on public.%I', t);
        execute format('create trigger drop_notices after delete on public.%I for each row execute function public.drop_notices()', t);
    end loop;
end;
$$;

-- The same for someone who left a class and can no longer open it.
create or replace function public.drop_class_notices()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    delete from public.notifications
    where class_id = old.class_id and user_id = (to_jsonb(old) ->> tg_argv[0])::uuid;
    return null;
end;
$$;
drop trigger if exists drop_class_notices on public.class_members;
create trigger drop_class_notices after delete on public.class_members
    for each row execute function public.drop_class_notices('student_id');
drop trigger if exists drop_class_notices on public.class_teachers;
create trigger drop_class_notices after delete on public.class_teachers
    for each row execute function public.drop_class_notices('teacher_id');

-- ---------------------------------------------------------------------------
-- 10) Activity log
-- ---------------------------------------------------------------------------
-- One row per saved sheet, not one per student.
create or replace function public.log_attendance()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    r record;
begin
    for r in select class_id, att_date, count(*) as n from changed group by class_id, att_date loop
        perform public.log_activity(case when tg_op = 'INSERT' then 'Attendance saved' else 'Attendance updated' end,
            to_char(r.att_date, 'Mon FMDD, YYYY') || ' · ' || r.n || case when r.n = 1 then ' student' else ' students' end,
            'Saved', r.class_id, 'attendance', null);
    end loop;
    return null;
end;
$$;
drop trigger if exists log_attendance_insert on public.attendance;
create trigger log_attendance_insert after insert on public.attendance
    referencing new table as changed for each statement execute function public.log_attendance();
drop trigger if exists log_attendance_update on public.attendance;
create trigger log_attendance_update after update on public.attendance
    referencing new table as changed for each statement execute function public.log_attendance();

create or replace function public.log_scores()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    r record;
begin
    for r in select a.class_id, a.id, a.title, count(*) as n from changed s join public.assignments a on a.id = s.assignment_id
             group by a.class_id, a.id, a.title loop
        perform public.log_activity('Scores saved', r.title || ' · ' || r.n || case when r.n = 1 then ' student' else ' students' end,
            'Saved', r.class_id, 'assignment_scores', r.id);
    end loop;
    return null;
end;
$$;
drop trigger if exists log_scores_insert on public.assignment_scores;
create trigger log_scores_insert after insert on public.assignment_scores
    referencing new table as changed for each statement execute function public.log_scores();
drop trigger if exists log_scores_update on public.assignment_scores;
create trigger log_scores_update after update on public.assignment_scores
    referencing new table as changed for each statement execute function public.log_scores();

create or replace function public.log_submission()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    a public.assignments%rowtype;
begin
    select * into a from public.assignments where id = coalesce(new.assignment_id, old.assignment_id);
    if not found then
        return null;
    end if;
    if tg_op <> 'DELETE' and new.completed_at is not null and (tg_op = 'INSERT' or old.completed_at is null) then
        perform public.log_activity(a.task_type || ' submitted', a.title, 'Submitted', a.class_id, 'assignment_completions', a.id);
    elsif tg_op = 'DELETE' and old.completed_at is not null then
        perform public.log_activity(a.task_type || ' submission undone', a.title, 'Removed', a.class_id, 'assignment_completions', a.id);
    end if;
    return null;
end;
$$;
drop trigger if exists log_submission on public.assignment_completions;
create trigger log_submission after insert or update or delete on public.assignment_completions
    for each row execute function public.log_submission();

create or replace function public.log_officer()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    perform public.log_activity(
        case when not old.is_officer then 'Officer added' when not new.is_officer then 'Officer removed' else 'Officer updated' end,
        coalesce((select full_name from public.profiles where id = new.student_id), 'A student')
            || coalesce(' · ' || nullif(coalesce(new.officer_title, old.officer_title), ''), ''),
        case when new.is_officer then 'Active' else 'Removed' end, new.class_id, 'class_members', new.student_id);
    return null;
end;
$$;
drop trigger if exists log_officer on public.class_members;
create trigger log_officer after update on public.class_members
    for each row when ((old.is_officer, old.officer_title, old.can_attendance)
                       is distinct from (new.is_officer, new.officer_title, new.can_attendance))
    execute function public.log_officer();

create or replace function public.log_co_teacher()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    r public.class_teachers%rowtype := coalesce(new, old);
begin
    perform public.log_activity(case when tg_op = 'INSERT' then 'Teacher added' else 'Teacher removed' end,
        coalesce((select full_name from public.profiles where id = r.teacher_id), 'A teacher'),
        case when tg_op = 'INSERT' then 'Active' else 'Removed' end, r.class_id, 'class_teachers', r.teacher_id);
    return null;
end;
$$;
drop trigger if exists log_co_teacher on public.class_teachers;
create trigger log_co_teacher after insert or delete on public.class_teachers
    for each row execute function public.log_co_teacher();

create or replace function public.log_subject()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    r public.subject_classes%rowtype := coalesce(new, old);
begin
    perform public.log_activity(case when tg_op = 'INSERT' then 'Subject added' else 'Subject removed' end,
        coalesce((select name from public.subjects where id = r.subject_id), 'A subject'),
        case when tg_op = 'INSERT' then 'Active' else 'Removed' end, r.class_id, 'subject_classes', r.subject_id);
    return null;
end;
$$;
drop trigger if exists log_subject on public.subject_classes;
create trigger log_subject after insert or delete on public.subject_classes
    for each row execute function public.log_subject();

create or replace function public.log_schedule_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    r public.schedule_changes%rowtype := coalesce(new, old);
begin
    perform public.log_activity(case when tg_op = 'INSERT' then 'Schedule change posted' else 'Schedule change removed' end,
        coalesce(r.title, r.kind) || ' · ' || to_char(r.change_date, 'Mon FMDD, YYYY'),
        case when tg_op = 'INSERT' then 'Published' else 'Removed' end, null, 'schedule_changes', r.id);
    return null;
end;
$$;
drop trigger if exists log_schedule_change on public.schedule_changes;
create trigger log_schedule_change after insert or delete on public.schedule_changes
    for each row execute function public.log_schedule_change();

-- Clearing leaves one row that says who cleared it and how much.
create or replace function public.clear_activity_log()
returns integer language plpgsql security definer set search_path = public as $$
declare
    n integer;
begin
    if not public.is_admin() then
        raise exception 'Only administrators can clear the activity logs' using errcode = '42501';
    end if;
    delete from public.activity_log where id is not null;
    get diagnostics n = row_count;
    perform public.log_activity('Activity logs cleared', n || case when n = 1 then ' entry' else ' entries' end || ' removed.',
        'Removed', null, 'activity_log', null);
    return n;
end;
$$;
revoke all on function public.clear_activity_log() from public, anon;
grant execute on function public.clear_activity_log() to authenticated;

-- ---------------------------------------------------------------------------
-- 11) System notices
-- ---------------------------------------------------------------------------
-- p_user is new: with p_audience 'person' the notice goes to that account alone.
drop function if exists public.admin_broadcast(text, text, text);
create or replace function public.admin_broadcast(p_title text, p_message text, p_audience text, p_user uuid default null)
returns integer language plpgsql security definer set search_path = public as $$
declare
    recipients uuid[];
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

    select array_agg(id) into recipients from public.profiles
    where case p_audience when 'all' then true when 'person' then id = p_user else role = p_audience end;
    if recipients is null then
        raise exception 'Nobody matches that choice. Pick someone else.' using errcode = 'P0002';
    end if;
    perform public.notify_users(recipients, btrim(p_title), btrim(p_message), 'system', null, null, null,
        'broadcast:' || gen_random_uuid());
    return array_length(recipients, 1);
end;
$$;
revoke all on function public.admin_broadcast(text, text, text, uuid) from public, anon;
grant execute on function public.admin_broadcast(text, text, text, uuid) to authenticated;

-- Trigger functions are not for calling directly.
revoke all on function public.attachments_guard(), public.notify_event(), public.notify_submission(), public.notify_score(),
    public.notify_officer(), public.notify_co_teacher(), public.notify_tutoring(), public.close_review_notices(),
    public.drop_notices(), public.drop_class_notices(), public.log_attendance(), public.log_scores(), public.log_submission(),
    public.log_officer(), public.log_co_teacher(), public.log_subject(), public.log_schedule_change()
    from public, anon, authenticated;
