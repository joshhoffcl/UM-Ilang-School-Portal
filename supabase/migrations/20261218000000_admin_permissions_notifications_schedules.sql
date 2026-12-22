-- Administrators, permissions, titles, in-app notifications, assignment progress and schedule conflicts.
--
-- 1) profiles: is_admin, title (teacher title or student position, free text), permissions (overrides of the
--    role defaults), must_change_password. A guard trigger stops users granting themselves any of these and
--    keeps at least one administrator.
-- 2) has_perm(): the backend check for every permission. Restrictive policies apply it to each module.
-- 3) Admin functions: user list, user update, system notice.
-- 4) Notifications: dedupe key, links, triggers that write them, realtime.
-- 5) Assignment progress: a completion row with completed_at null means "in progress".
-- 6) Schedules: teacher, room and section overlap checks, serialised per day.
--
-- Bootstrap the first administrator once, in the SQL editor (no credentials live in code):
--   update public.profiles set is_admin = true
--   where id = (select id from auth.users where lower(email) = lower('<admin email>'));

-- ---------------------------------------------------------------------------
-- 1) Profile columns
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists is_admin boolean not null default false;
alter table public.profiles add column if not exists title text;
alter table public.profiles add column if not exists permissions jsonb not null default '{}'::jsonb;
alter table public.profiles add column if not exists must_change_password boolean not null default false;

alter table public.profiles drop constraint if exists profiles_permissions_object;
alter table public.profiles add constraint profiles_permissions_object check (jsonb_typeof(permissions) = 'object');
alter table public.profiles drop constraint if exists profiles_title_length;
alter table public.profiles add constraint profiles_title_length check (title is null or char_length(title) <= 80);

-- Usernames are unique regardless of letter case.
create unique index if not exists profiles_username_lower on public.profiles (lower("Username"));

-- True when the signed-in user is an administrator.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
    select exists (select 1 from public.profiles where id = auth.uid() and is_admin);
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- What each role may do when the administrator has not set the permission. Keys not listed are off.
-- Keep in step with PERMISSIONS in logic.js.
create or replace function public.perm_default(p_role text, p_key text)
returns boolean language sql immutable set search_path = public as $$
    select case
        when p_role = 'teacher' then p_key = any (array[
            'announcements.post', 'assignments.post', 'events.manage', 'lost_found.post',
            'reports.submit', 'reports.review', 'schedules.manage', 'students.manage', 'tutoring.post'])
        when p_role = 'student' then p_key = any (array[
            'announcements.post', 'assignments.post', 'lost_found.post', 'reports.submit', 'tutoring.post'])
        else false
    end;
$$;

-- The backend permission check: administrators have every permission; otherwise the administrator's
-- setting for this account, or the role default. A school title never grants anything by itself.
create or replace function public.has_perm(p_key text)
returns boolean language sql stable security definer set search_path = public as $$
    select coalesce((
        select case
            when p.is_admin then true
            when p.permissions ? p_key then (p.permissions ->> p_key)::boolean
            else public.perm_default(p.role, p_key)
        end
        from public.profiles p
        where p.id = auth.uid()
    ), false);
$$;
revoke all on function public.has_perm(text) from public, anon;
grant execute on function public.has_perm(text) to authenticated;

-- Guard on every profile change. Signed-in non-administrators cannot change is_admin, permissions or title,
-- and can only clear (not set) must_change_password. The SQL editor and the server functions (no auth.uid())
-- are trusted. Usernames are checked whenever they change. The last administrator cannot be removed.
create or replace function public.profiles_account_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    if tg_op = 'DELETE' then
        if old.is_admin and not exists (select 1 from public.profiles where is_admin and id <> old.id) then
            raise exception 'This is the only administrator account, so it cannot be deleted.' using errcode = '42501';
        end if;
        return old;
    end if;

    -- Refused outright (not silently undone), so an attempt to raise one's own access fails visibly.
    if auth.uid() is not null and not public.is_admin() then
        if new.is_admin is distinct from old.is_admin
           or new.permissions is distinct from old.permissions
           or new.title is distinct from old.title then
            raise exception 'Only an administrator can change access, permissions or titles.' using errcode = '42501';
        end if;
        if new.must_change_password and not old.must_change_password then
            raise exception 'Only an administrator can require a password change.' using errcode = '42501';
        end if;
    end if;

    if new.role <> 'teacher' then
        new.is_admin := false;
    end if;

    if old.is_admin and not new.is_admin
       and not exists (select 1 from public.profiles where is_admin and id <> old.id) then
        raise exception 'This is the only administrator account. Make another administrator first.' using errcode = '42501';
    end if;

    if new."Username" is distinct from old."Username" and new."Username" is not null
       and new."Username" !~ '^[a-z0-9][a-z0-9._]{2,29}$' then
        raise exception 'Usernames are 3 to 30 characters: lowercase letters, numbers, dots and underscores, starting with a letter or number.'
            using errcode = '22023';
    end if;

    new.title := nullif(btrim(new.title), '');
    return new;
end;
$$;

drop trigger if exists profiles_account_guard on public.profiles;
create trigger profiles_account_guard
    before update or delete on public.profiles
    for each row execute function public.profiles_account_guard();

-- Administrators may grant the moderator flag too (it was moderator-only).
create or replace function public.profiles_moderator_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    if new.can_moderate is distinct from old.can_moderate
       and auth.uid() is not null
       and not (public.is_moderator() or public.is_admin()) then
        new.can_moderate := old.can_moderate;
    end if;
    if new.role <> 'teacher' then
        new.can_moderate := false;
    end if;
    return new;
end;
$$;

-- Names with titles for display beside posts and events ("Juan Dela Cruz · JHS Program Head").
create or replace function public.profile_labels(p_ids uuid[])
returns table (id uuid, full_name text, title text, role text)
language sql stable security definer set search_path = public as $$
    select p.id, p.full_name, p.title, p.role
    from public.profiles p
    where p.id = any (p_ids) and auth.uid() is not null;
$$;
revoke all on function public.profile_labels(uuid[]) from public, anon;
grant execute on function public.profile_labels(uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 2) Permissions on each module (restrictive: they narrow what the existing policies allow)
-- ---------------------------------------------------------------------------
drop policy if exists "announcements perm insert" on public.announcements;
create policy "announcements perm insert" on public.announcements as restrictive for insert to authenticated
    with check (public.has_perm('announcements.post'));
drop policy if exists "announcements perm update" on public.announcements;
create policy "announcements perm update" on public.announcements as restrictive for update to authenticated
    using (public.has_perm('announcements.post'));

drop policy if exists "assignments perm insert" on public.assignments;
create policy "assignments perm insert" on public.assignments as restrictive for insert to authenticated
    with check (public.has_perm('assignments.post'));
drop policy if exists "assignments perm update" on public.assignments;
create policy "assignments perm update" on public.assignments as restrictive for update to authenticated
    using (public.has_perm('assignments.post'));

-- Events: teachers and delegated students by default; the administrator's setting wins when present.
create or replace function public.can_manage_events()
returns boolean language sql stable security definer set search_path = public as $$
    select case
        when exists (select 1 from public.profiles where id = auth.uid() and (is_admin or permissions ? 'events.manage'))
            then public.has_perm('events.manage')
        else public.is_teacher() or exists (select 1 from public.event_managers m where m.user_id = auth.uid())
    end;
$$;

-- "Authenticated users can create events" let any account add school events; this closes that.
drop policy if exists "events perm insert" on public.events;
create policy "events perm insert" on public.events as restrictive for insert to authenticated
    with check (public.can_manage_events());
drop policy if exists "events perm update" on public.events;
create policy "events perm update" on public.events as restrictive for update to authenticated
    using (public.can_manage_events());

drop policy if exists "lost found perm insert" on public.lost_found;
create policy "lost found perm insert" on public.lost_found as restrictive for insert to authenticated
    with check (public.has_perm('lost_found.post'));

drop policy if exists "reports perm insert" on public.reports;
create policy "reports perm insert" on public.reports as restrictive for insert to authenticated
    with check (public.has_perm('reports.submit'));

drop policy if exists "tutoring perm insert" on public.tutoring_listings;
create policy "tutoring perm insert" on public.tutoring_listings as restrictive for insert to authenticated
    with check (public.has_perm('tutoring.post'));

-- Schedules, rooms, exams and schedule changes: writing needs schedules.manage (reading is unchanged).
do $$
declare
    t text;
    op text;
begin
    foreach t in array array['schedules', 'rooms', 'exam_assignments', 'schedule_changes'] loop
        foreach op in array array['insert', 'update', 'delete'] loop
            execute format('drop policy if exists %I on public.%I', t || ' perm ' || op, t);
            execute format(
                'create policy %I on public.%I as restrictive for %s to authenticated %s (public.has_perm(''schedules.manage''))',
                t || ' perm ' || op, t, op, case when op = 'insert' then 'with check' else 'using' end);
        end loop;
    end loop;
end $$;

-- Reports: reviewing needs reports.review (same function as 20261211 plus that check).
create or replace function public.update_report(p_id text, p_status text, p_response text)
returns void language plpgsql security definer set search_path = public as $$
declare
    current_row public.reports%rowtype;
begin
    if not public.is_teacher() or not public.has_perm('reports.review') then
        raise exception 'You do not have permission to review reports' using errcode = '42501';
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

    if current_row.status = 'Escalated' and not public.is_moderator() then
        raise exception 'This report was escalated to guidance staff' using errcode = '42501';
    end if;

    update public.reports
    set status = p_status, response = nullif(p_response, '')
    where id = current_row.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3) Administrator functions
-- ---------------------------------------------------------------------------
-- Every account with what the User Management page shows. Passwords are never readable.
create or replace function public.admin_user_list()
returns table (
    id uuid, full_name text, role text, username text, email text, section text, student_id text,
    title text, permissions jsonb, is_admin boolean, can_moderate boolean, must_change_password boolean,
    created_at timestamptz, last_sign_in_at timestamptz
)
language plpgsql stable security definer set search_path = public as $$
begin
    if not public.is_admin() then
        raise exception 'Only administrators can view accounts' using errcode = '42501';
    end if;
    return query
        select p.id, p.full_name, p.role, p."Username", u.email::text, p.section, p.student_id,
               p.title, p.permissions, p.is_admin, p.can_moderate, p.must_change_password,
               p.created_at, u.last_sign_in_at
        from public.profiles p
        join auth.users u on u.id = p.id
        order by p.role, p.full_name;
end;
$$;
revoke all on function public.admin_user_list() from public, anon;
grant execute on function public.admin_user_list() to authenticated;

-- Saves one account from the edit dialog. p_permissions holds only known keys with true/false values;
-- a key that is left out follows the role default.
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
        if k not in ('announcements.post', 'assignments.post', 'events.manage', 'lost_found.post', 'reports.submit',
                     'reports.review', 'schedules.manage', 'students.manage', 'tutoring.post') then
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
        permissions = coalesce(p_permissions, '{}'::jsonb),
        is_admin = coalesce(p_is_admin, false),
        can_moderate = coalesce(p_can_moderate, false)
    where id = p_id;
end;
$$;
revoke all on function public.admin_update_user(uuid, text, text, text, text, jsonb, boolean, boolean) from public, anon;
grant execute on function public.admin_update_user(uuid, text, text, text, text, jsonb, boolean, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 4) Notifications
-- ---------------------------------------------------------------------------
alter table public.notifications add column if not exists link_page text;
alter table public.notifications add column if not exists ref_id uuid;
alter table public.notifications add column if not exists dedupe_key text;
alter table public.notifications enable row level security;

-- One notification per user per event; NULL keys never collide.
create unique index if not exists notifications_user_dedupe on public.notifications (user_id, dedupe_key);
create index if not exists notifications_user_unread on public.notifications (user_id, is_read, created_at desc);

-- Users may only flip is_read on their own rows (the update policy already limits rows to their own).
revoke insert, update, delete on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (is_read) on public.notifications to authenticated;

-- Writes one notification to each recipient. With p_refresh an existing one for the same key is brought back
-- as unread (used for edits, so repeated edits do not pile up); otherwise duplicates are skipped.
create or replace function public.notify_users(
    p_users uuid[], p_title text, p_message text, p_type text, p_class uuid,
    p_page text, p_ref uuid, p_key text, p_refresh boolean default false
)
returns void language plpgsql security definer set search_path = public as $$
begin
    if p_refresh then
        insert into public.notifications (user_id, title, message, type, class_id, link_page, ref_id, dedupe_key)
        select distinct u, left(p_title, 140), left(p_message, 400), p_type, p_class, p_page, p_ref, p_key
        from unnest(p_users) u where u is not null
        on conflict (user_id, dedupe_key) do update
            set title = excluded.title, message = excluded.message, is_read = false, created_at = now();
    else
        insert into public.notifications (user_id, title, message, type, class_id, link_page, ref_id, dedupe_key)
        select distinct u, left(p_title, 140), left(p_message, 400), p_type, p_class, p_page, p_ref, p_key
        from unnest(p_users) u where u is not null
        on conflict (user_id, dedupe_key) do nothing;
    end if;
end;
$$;
revoke all on function public.notify_users(uuid[], text, text, text, uuid, text, uuid, text, boolean) from public, anon, authenticated;

-- Everyone who belongs to a class: its students, owner, co-teachers and subject teachers.
create or replace function public.class_audience(p_class uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
    select m.student_id from public.class_members m where m.class_id = p_class
    union select c.owner_id from public.classes c where c.id = p_class
    union select t.teacher_id from public.class_teachers t where t.class_id = p_class
    union select s.teacher_id from public.subjects s join public.subject_classes sc on sc.subject_id = s.id where sc.class_id = p_class;
$$;
revoke all on function public.class_audience(uuid) from public, anon, authenticated;

-- Announcements: school-wide posts reach everyone, class posts reach the class. Copies sent to several
-- sections share post_group, which is the dedupe key, so nobody hears about one post twice.
create or replace function public.notify_announcement()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    recipients uuid[];
begin
    if tg_op = 'UPDATE' and new.title is not distinct from old.title and new.body is not distinct from old.body then
        return new;
    end if;

    if new.class_id is null then
        select array_agg(id) into recipients from public.profiles where id <> new.created_by;
    else
        select array_agg(a) into recipients from public.class_audience(new.class_id) a where a <> new.created_by;
    end if;

    perform public.notify_users(recipients,
        case when tg_op = 'INSERT' then 'New announcement' else 'Announcement updated' end,
        new.title, 'announcement', new.class_id, 'announcements', new.id,
        case when tg_op = 'INSERT' then 'announcement:' else 'announcement-update:' end || new.post_group,
        tg_op = 'UPDATE');
    return new;
end;
$$;
drop trigger if exists notify_announcement on public.announcements;
create trigger notify_announcement after insert or update on public.announcements
    for each row execute function public.notify_announcement();

-- Assignments: the class's students. Edits notify only when something students act on changes.
create or replace function public.notify_assignment()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    recipients uuid[];
    due text;
begin
    if tg_op = 'UPDATE' and (new.title, new.due_date, new.due_time, new.instructions, new.details, new.points)
        is not distinct from (old.title, old.due_date, old.due_time, old.instructions, old.details, old.points) then
        return new;
    end if;

    select array_agg(m.student_id) into recipients
    from public.class_members m where m.class_id = new.class_id and m.student_id <> new.created_by;

    due := case when new.due_date is null then 'No due date'
                else 'Due ' || to_char(new.due_date, 'Mon FMDD') || coalesce(' at ' || to_char(new.due_time, 'FMHH12:MI AM'), '') end;

    perform public.notify_users(recipients,
        case when tg_op = 'INSERT' then 'New ' || lower(new.task_type) else 'Updated ' || lower(new.task_type) end,
        new.title || ' · ' || due, 'assignment', new.class_id, 'classes', new.id,
        case when tg_op = 'INSERT' then 'assignment:' else 'assignment-update:' end || new.post_group,
        tg_op = 'UPDATE');
    return new;
end;
$$;
drop trigger if exists notify_assignment on public.assignments;
create trigger notify_assignment after insert or update on public.assignments
    for each row execute function public.notify_assignment();

-- Lost and Found: pending items go to the moderators; approved items are visible to everyone, so everyone
-- hears about them; the submitter hears every decision on their own item.
create or replace function public.notify_lost_found()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    recipients uuid[];
    label text := new.kind || ': ' || new.item;
begin
    if tg_op = 'INSERT' and new.status = 'pending' then
        select array_agg(id) into recipients from public.profiles
        where (can_moderate or is_admin) and id <> new.submitted_by;
        perform public.notify_users(recipients, 'Lost and Found item to review', label,
            'lost_found', null, 'lost-and-found', new.id, 'lf-review:' || new.id);
        return new;
    end if;

    if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
        select array_agg(id) into recipients from public.profiles where id <> new.submitted_by;
        perform public.notify_users(recipients, 'New Lost and Found post', label,
            'lost_found', null, 'lost-and-found', new.id, 'lf:' || new.id);
    end if;

    if tg_op = 'UPDATE' and new.status is distinct from old.status then
        perform public.notify_users(array[new.submitted_by],
            'Your Lost and Found post was ' || new.status, label,
            'lost_found', null, 'lost-and-found', new.id, 'lf-status:' || new.id || ':' || new.status);
    end if;
    return new;
end;
$$;
drop trigger if exists notify_lost_found on public.lost_found;
create trigger notify_lost_found after insert or update on public.lost_found
    for each row execute function public.notify_lost_found();

-- Reports: the person who sent it hears when its status or the staff reply changes.
create or replace function public.notify_report()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    if (new.status, new.response) is not distinct from (old.status, old.response) then
        return new;
    end if;
    perform public.notify_users(array[new.submitted_by],
        'Update on your ' || lower(new.kind), new.subject || ' · ' || new.status,
        'report', null, 'reports', new.id, 'report:' || new.id, true);
    return new;
end;
$$;
drop trigger if exists notify_report on public.reports;
create trigger notify_report after update on public.reports
    for each row execute function public.notify_report();

-- Schedule changes: the affected section's students, or everyone for a school-wide change.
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
        select array_agg(id) into recipients from public.profiles where id <> new.created_by;
    else
        select array_agg(id) into recipients from public.profiles where role = 'student' and section = target_section;
    end if;

    perform public.notify_users(recipients, 'Schedule change: ' || lower(new.kind),
        to_char(new.change_date, 'Dy, Mon FMDD') || coalesce(' · ' || new.reason, ''),
        'schedule', null, 'my-schedule', new.id, 'change:' || new.id);
    return new;
end;
$$;
drop trigger if exists notify_schedule_change on public.schedule_changes;
create trigger notify_schedule_change after insert on public.schedule_changes
    for each row execute function public.notify_schedule_change();

-- Important system updates, sent by an administrator.
create or replace function public.admin_broadcast(p_title text, p_message text, p_audience text)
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
    if p_audience not in ('all', 'teacher', 'student') then
        raise exception 'Unknown audience: %', p_audience using errcode = '22023';
    end if;

    select array_agg(id) into recipients from public.profiles where p_audience = 'all' or role = p_audience;
    perform public.notify_users(recipients, btrim(p_title), btrim(p_message), 'system', null, null, null,
        'broadcast:' || gen_random_uuid());
    return coalesce(array_length(recipients, 1), 0);
end;
$$;
revoke all on function public.admin_broadcast(text, text, text) from public, anon;
grant execute on function public.admin_broadcast(text, text, text) to authenticated;

-- Live updates for the bell (RLS still limits each user to their own rows).
do $$
begin
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
       and not exists (select 1 from pg_publication_tables
                       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then
        alter publication supabase_realtime add table public.notifications;
    end if;
end $$;

-- ---------------------------------------------------------------------------
-- 5) Assignment progress
-- ---------------------------------------------------------------------------
-- Rows made by "Mark as done" keep completed_at = now() (Submitted). "Start" stores completed_at = null
-- (In progress). Students may move their own row between the two.
drop policy if exists "completions own update" on public.assignment_completions;
create policy "completions own update" on public.assignment_completions for update to authenticated
    using (student_id = auth.uid()) with check (student_id = auth.uid());

-- Counts only submitted work, so "in progress" rows do not read as done.
create or replace function public.class_completion_counts(p_class uuid)
returns table (assignment_id uuid, done bigint)
language sql stable set search_path = public as $$
    select c.assignment_id, count(*)
    from assignment_completions c
    join assignments a on a.id = c.assignment_id
    join class_members m on m.class_id = a.class_id and m.student_id = c.student_id
    where a.class_id = p_class and c.completed_at is not null
    group by c.assignment_id;
$$;

-- ---------------------------------------------------------------------------
-- 6) Schedule conflicts
-- ---------------------------------------------------------------------------
-- Rejects a class that overlaps (start < other end and other start < end) another class of the same teacher,
-- in the same room, or for the same section on that day. Editing a row skips the row itself. The advisory
-- lock makes saves for one day wait for each other, so two people saving at once cannot both get through.
create or replace function public.schedules_teacher_conflict_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    clash public.schedules%rowtype;
begin
    perform pg_advisory_xact_lock(hashtext('schedules:' || new.day));

    if new.teacher_id is not null then
        select * into clash from public.schedules
        where teacher_id = new.teacher_id and day = new.day and id <> new.id
          and start_time < new.end_time and new.start_time < end_time
        limit 1;
        if found then
            raise exception 'The teacher already has an assigned class during this time (% for %, % to %). Please select another available time slot.',
                clash.subject, clash.section, to_char(clash.start_time, 'FMHH12:MI AM'), to_char(clash.end_time, 'FMHH12:MI AM')
                using errcode = '23P01';
        end if;
    end if;

    select * into clash from public.schedules
    where room_id = new.room_id and day = new.day and id <> new.id
      and start_time < new.end_time and new.start_time < end_time
    limit 1;
    if found then
        raise exception 'That room is already booked during this time (% for %, % to %). Please choose another room or time.',
            clash.subject, clash.section, to_char(clash.start_time, 'FMHH12:MI AM'), to_char(clash.end_time, 'FMHH12:MI AM')
            using errcode = '23P01';
    end if;

    select * into clash from public.schedules
    where lower(btrim(section)) = lower(btrim(new.section)) and day = new.day and id <> new.id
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
