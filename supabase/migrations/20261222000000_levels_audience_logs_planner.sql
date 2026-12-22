-- School levels on classes, student audiences for announcements and events, activity logs, planner items in
-- the database, flashcard sharing within a grade level, and assignment notifications for a class's teachers.
--
-- 1) Classes are sections: each new class records its school level, grade level and (Senior High) strand.
-- 2) A student's level comes from their class, or else from the class named like their profile section.
-- 3) Announcements and events carry an audience: everyone, Junior High students or Senior High students.
-- 4) activity_log: written only by triggers (and the manage-students function); admins read all of it,
--    class teachers read their own classes' rows.
-- 5) planner_items: the dashboard to-do list and cork board notes, per user (they were in browser storage).
-- 6) study_sets.shared: other students of the same grade level may read a shared set; only the owner edits it.
-- 7) schedules: teachers change only their own classes' rows; administrators change anyone's.

-- ---------------------------------------------------------------------------
-- 1) Class levels
-- ---------------------------------------------------------------------------
alter table public.classes
    add column if not exists school_level text,
    add column if not exists grade_level smallint,
    add column if not exists strand text;

-- Older classes have no level (all three empty). Junior High is grades 7 to 10; Senior High 11 and 12 with a strand.
alter table public.classes drop constraint if exists classes_level_check;
-- coalesce: a missing grade or strand would make the test unknown, and a check lets unknown through.
alter table public.classes add constraint classes_level_check check (coalesce(
    (school_level is null and grade_level is null and strand is null)
    or (school_level = 'JHS' and grade_level between 7 and 10 and strand is null)
    or (school_level = 'SHS' and grade_level between 11 and 12 and strand in ('HUMSS', 'ABM', 'STEM')), false)
);

-- ---------------------------------------------------------------------------
-- 2) A student's level
-- ---------------------------------------------------------------------------
-- The class the student belongs to comes first; otherwise the class whose name is their section. Internal only.
create or replace function public.user_class_level(p_user uuid)
returns table (school_level text, grade_level smallint)
language sql stable security definer set search_path = public as $$
    select c.school_level, c.grade_level
    from public.classes c
    where c.school_level is not null
      and (exists (select 1 from public.class_members m where m.class_id = c.id and m.student_id = p_user)
           or lower(c.name) = (select lower(p.section) from public.profiles p where p.id = p_user and p.role = 'student'))
    order by exists (select 1 from public.class_members m where m.class_id = c.id and m.student_id = p_user) desc,
             c.created_at
    limit 1;
$$;
revoke all on function public.user_class_level(uuid) from public, anon, authenticated;

-- The signed-in user's school level ('JHS', 'SHS' or null).
create or replace function public.my_school_level()
returns text language sql stable security definer set search_path = public as $$
    select school_level from public.user_class_level(auth.uid());
$$;
revoke all on function public.my_school_level() from public, anon;
grant execute on function public.my_school_level() to authenticated;

-- Whether the signed-in user may see content meant for an audience. Staff see everything; students see
-- 'all' and their own level. Students with no level yet see only 'all'.
create or replace function public.sees_audience(p_audience text)
returns boolean language sql stable security definer set search_path = public as $$
    select p_audience is null or p_audience = 'all'
        or not exists (select 1 from public.profiles where id = auth.uid() and role = 'student')
        or p_audience = public.my_school_level();
$$;
revoke all on function public.sees_audience(text) from public, anon;
grant execute on function public.sees_audience(text) to authenticated;

-- True when the signed-in user and p_owner are both students of the same grade level. Reveals only that.
create or replace function public.shares_grade_with(p_owner uuid)
returns boolean language sql stable security definer set search_path = public as $$
    select exists (select 1 from public.profiles where id = auth.uid() and role = 'student')
       and exists (select 1 from public.profiles where id = p_owner and role = 'student')
       and (select grade_level from public.user_class_level(auth.uid()))
           = (select grade_level from public.user_class_level(p_owner));
$$;
revoke all on function public.shares_grade_with(uuid) from public, anon;
grant execute on function public.shares_grade_with(uuid) to authenticated;

-- The sections (classes) staff can choose when generating accounts, with their levels.
create or replace function public.section_options()
returns table (class_id uuid, name text, school_level text, grade_level smallint, strand text)
language sql stable security definer set search_path = public as $$
    select c.id, c.name, c.school_level, c.grade_level, c.strand
    from public.classes c
    where c.school_level is not null and (public.is_admin() or public.is_teacher())
    order by c.grade_level, c.name;
$$;
revoke all on function public.section_options() from public, anon;
grant execute on function public.section_options() to authenticated;

-- ---------------------------------------------------------------------------
-- 3) Audiences
-- ---------------------------------------------------------------------------
alter table public.announcements add column if not exists audience text not null default 'all';
alter table public.announcements drop constraint if exists announcements_audience_check;
alter table public.announcements add constraint announcements_audience_check check (audience in ('all', 'JHS', 'SHS'));

alter table public.events add column if not exists audience text not null default 'all';
alter table public.events drop constraint if exists events_audience_check;
alter table public.events add constraint events_audience_check check (audience in ('all', 'JHS', 'SHS'));

-- Class posts already reach only their class, so the audience applies to school-wide ones.
drop policy if exists "announcements audience" on public.announcements;
create policy "announcements audience" on public.announcements as restrictive for select to authenticated
    using (class_id is not null or created_by = auth.uid() or public.sees_audience(audience));

drop policy if exists "events audience" on public.events;
create policy "events audience" on public.events as restrictive for select to authenticated
    using (created_by = auth.uid() or public.sees_audience(audience));

-- School-wide announcements reach staff and the students of the chosen level.
create or replace function public.notify_announcement()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    recipients uuid[];
begin
    if tg_op = 'UPDATE' and new.title is not distinct from old.title and new.body is not distinct from old.body then
        return new;
    end if;

    if new.class_id is null then
        select array_agg(p.id) into recipients from public.profiles p
        where p.id <> new.created_by
          and (new.audience = 'all' or p.role <> 'student'
               or (select l.school_level from public.user_class_level(p.id) l) = new.audience);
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

-- ---------------------------------------------------------------------------
-- Assignment notifications: the class's teachers too (not only its students), so a teacher hears about
-- assignments a co-teacher or a permitted student posts. The poster is never notified.
-- ---------------------------------------------------------------------------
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

    select array_agg(a) into recipients from public.class_audience(new.class_id) a where a <> new.created_by;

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

-- ---------------------------------------------------------------------------
-- 4) Activity log
-- ---------------------------------------------------------------------------
create table if not exists public.activity_log (
    id bigint generated always as identity primary key,
    actor_id uuid references public.profiles(id) on delete set null,
    actor_name text,
    actor_role text,
    action text not null,
    description text,
    status text,
    class_id uuid references public.classes(id) on delete cascade,
    ref_table text,
    ref_id uuid,
    created_at timestamptz not null default now()
);
create index if not exists activity_log_recent on public.activity_log (created_at desc);
create index if not exists activity_log_class on public.activity_log (class_id, created_at desc);

alter table public.activity_log enable row level security;
revoke all on public.activity_log from anon, authenticated;
grant select on public.activity_log to authenticated;

drop policy if exists "activity read" on public.activity_log;
create policy "activity read" on public.activity_log for select to authenticated
    using (public.is_admin() or (class_id is not null and public.is_class_teacher(class_id)));

-- One log row for the signed-in user. p_anonymous hides who did it (anonymous reports).
create or replace function public.log_activity(
    p_action text, p_description text, p_status text, p_class uuid, p_table text, p_ref uuid,
    p_anonymous boolean default false
)
returns void language plpgsql security definer set search_path = public as $$
declare
    who public.profiles%rowtype;
begin
    -- Deleting a class also deletes its posts and members; those rows have no class left to be logged under.
    if p_class is not null and not exists (select 1 from public.classes where id = p_class) then
        return;
    end if;
    if not p_anonymous then
        select * into who from public.profiles where id = auth.uid();
    end if;
    insert into public.activity_log (actor_id, actor_name, actor_role, action, description, status, class_id, ref_table, ref_id)
    values (case when p_anonymous then null else who.id end,
            case when p_anonymous then 'Anonymous' else coalesce(who.full_name, 'System') end,
            case when p_anonymous then null
                 when who.is_admin then 'admin' else who.role end,
            p_action, left(p_description, 500), p_status, p_class, p_table, p_ref);
end;
$$;
revoke all on function public.log_activity(text, text, text, uuid, text, uuid, boolean) from public, anon, authenticated;

-- A class's name, or "Whole school" for school-wide posts.
create or replace function public.class_label(p_class uuid)
returns text language sql stable security definer set search_path = public as $$
    select coalesce((select c.name from public.classes c where c.id = p_class), 'Whole school');
$$;
revoke all on function public.class_label(uuid) from public, anon, authenticated;

create or replace function public.log_announcement()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    if tg_op = 'INSERT' then
        perform public.log_activity('Announcement posted',
            new.title || ' · ' || public.class_label(new.class_id)
                || case when new.class_id is null and new.audience <> 'all'
                        then ' (' || case new.audience when 'JHS' then 'Junior High' else 'Senior High' end || ' students)' else '' end,
            'Published', new.class_id, 'announcements', new.id);
    elsif tg_op = 'UPDATE' then
        if (new.title, new.body, new.pinned) is distinct from (old.title, old.body, old.pinned) then
            perform public.log_activity(case when new.pinned and not old.pinned then 'Announcement pinned' else 'Announcement edited' end,
                new.title || ' · ' || public.class_label(new.class_id), 'Published', new.class_id, 'announcements', new.id);
        end if;
    else
        perform public.log_activity('Announcement deleted', old.title || ' · ' || public.class_label(old.class_id),
            'Removed', old.class_id, 'announcements', old.id);
    end if;
    return null;
end;
$$;
drop trigger if exists log_announcement on public.announcements;
create trigger log_announcement after insert or update or delete on public.announcements
    for each row execute function public.log_announcement();

create or replace function public.log_assignment()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    if tg_op = 'INSERT' then
        perform public.log_activity(new.task_type || ' posted',
            new.title || coalesce(' · due ' || to_char(new.due_date, 'Mon FMDD, YYYY'), ''), 'Published', new.class_id, 'assignments', new.id);
    elsif tg_op = 'UPDATE' then
        if (new.title, new.due_date, new.due_time, new.instructions, new.details, new.points)
            is distinct from (old.title, old.due_date, old.due_time, old.instructions, old.details, old.points) then
            perform public.log_activity(new.task_type || ' edited', new.title, 'Published', new.class_id, 'assignments', new.id);
        end if;
    else
        perform public.log_activity(old.task_type || ' deleted', old.title, 'Removed', old.class_id, 'assignments', old.id);
    end if;
    return null;
end;
$$;
drop trigger if exists log_assignment on public.assignments;
create trigger log_assignment after insert or update or delete on public.assignments
    for each row execute function public.log_assignment();

-- Reports: only the kind is logged, never the subject or details, and anonymous senders stay anonymous.
create or replace function public.log_report()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    if tg_op = 'INSERT' then
        perform public.log_activity(new.kind || ' submitted', 'A ' || lower(new.kind) || ' was sent'
            || case when new.assigned_to is null then ' to school staff.' else ' to a chosen teacher.' end,
            new.status, null, 'reports', new.id, new.is_anonymous);
    elsif new.status is distinct from old.status then
        perform public.log_activity(old.kind || ' reviewed', 'Status changed from ' || old.status || ' to ' || new.status || '.',
            new.status, null, 'reports', new.id);
    end if;
    return null;
end;
$$;
drop trigger if exists log_report on public.reports;
create trigger log_report after insert or update on public.reports
    for each row execute function public.log_report();

create or replace function public.log_lost_found()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    if tg_op = 'INSERT' then
        perform public.log_activity(new.kind || ' item reported', new.item || coalesce(' · ' || new.location, ''),
            initcap(new.status), null, 'lost_found', new.id);
    elsif new.status is distinct from old.status then
        perform public.log_activity('Item ' || new.status, new.item, initcap(new.status), null, 'lost_found', new.id);
    end if;
    return null;
end;
$$;
drop trigger if exists log_lost_found on public.lost_found;
create trigger log_lost_found after insert or update on public.lost_found
    for each row execute function public.log_lost_found();

create or replace function public.log_event()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    if tg_op = 'INSERT' then
        perform public.log_activity('Event added', new.title || ' · ' || to_char(new.event_date, 'Mon FMDD, YYYY'),
            'Published', null, 'events', new.id);
    elsif tg_op = 'UPDATE' then
        perform public.log_activity('Event edited', new.title, 'Published', null, 'events', new.id);
    else
        perform public.log_activity('Event deleted', old.title, 'Removed', null, 'events', old.id);
    end if;
    return null;
end;
$$;
drop trigger if exists log_event on public.events;
create trigger log_event after insert or update or delete on public.events
    for each row execute function public.log_event();

create or replace function public.log_schedule()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    if tg_op = 'INSERT' then
        perform public.log_activity('Class schedule added',
            new.subject || ' · ' || coalesce(new.section, '') || ' · ' || new.day || ' ' || to_char(new.start_time, 'FMHH12:MI AM'),
            'Scheduled', null, 'schedules', new.id);
    else
        perform public.log_activity('Class schedule removed', old.subject || ' · ' || coalesce(old.section, ''),
            'Removed', null, 'schedules', old.id);
    end if;
    return null;
end;
$$;
drop trigger if exists log_schedule on public.schedules;
create trigger log_schedule after insert or delete on public.schedules
    for each row execute function public.log_schedule();

create or replace function public.log_exam()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    if tg_op = 'INSERT' then
        perform public.log_activity('Exam room assigned',
            new.subject || ' · ' || new.section || ' · ' || to_char(new.exam_date, 'Mon FMDD, YYYY'), 'Scheduled', null, 'exam_assignments', new.id);
    else
        perform public.log_activity('Exam room removed', old.subject || ' · ' || old.section, 'Removed', null, 'exam_assignments', old.id);
    end if;
    return null;
end;
$$;
drop trigger if exists log_exam on public.exam_assignments;
create trigger log_exam after insert or delete on public.exam_assignments
    for each row execute function public.log_exam();

create or replace function public.log_class()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    if tg_op = 'DELETE' then
        perform public.log_activity('Class deleted', old.name, 'Removed', null, 'classes', old.id);
        return null;
    end if;
    perform public.log_activity('Class created', new.name
        || coalesce(' · Grade ' || new.grade_level, '') || coalesce(' · ' || new.strand, ''), 'Active', new.id, 'classes', new.id);
    return null;
end;
$$;
drop trigger if exists log_class on public.classes;
create trigger log_class after insert or delete on public.classes
    for each row execute function public.log_class();

-- Joining and leaving a class. The student's name is in the description because a teacher may remove them.
create or replace function public.log_class_member()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    who text;
begin
    select full_name into who from public.profiles where id = coalesce(new.student_id, old.student_id);
    if tg_op = 'INSERT' then
        perform public.log_activity('Student joined', coalesce(who, 'A student') || ' joined the class.', 'Active', new.class_id, 'class_members', new.student_id);
    else
        perform public.log_activity('Student left', coalesce(who, 'A student') || ' left the class.', 'Removed', old.class_id, 'class_members', old.student_id);
    end if;
    return null;
end;
$$;
drop trigger if exists log_class_member on public.class_members;
create trigger log_class_member after insert or delete on public.class_members
    for each row execute function public.log_class_member();

-- ---------------------------------------------------------------------------
-- 5) Planner items (dashboard to-do list and cork board notes)
-- ---------------------------------------------------------------------------
create table if not exists public.planner_items (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
    kind text not null check (kind in ('todo', 'note')),
    title text not null check (char_length(btrim(title)) between 1 and 200),
    body text check (body is null or char_length(body) <= 1000),
    due_date date,
    done boolean not null default false,
    created_at timestamptz not null default now()
);
create index if not exists planner_items_user on public.planner_items (user_id, kind, created_at);

alter table public.planner_items enable row level security;
revoke all on public.planner_items from anon;
grant select, insert, update, delete on public.planner_items to authenticated;

drop policy if exists "planner own" on public.planner_items;
create policy "planner own" on public.planner_items for all to authenticated
    using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 6) Flashcard sharing
-- ---------------------------------------------------------------------------
alter table public.study_sets add column if not exists shared boolean not null default false;

-- Read-only for classmates of the same grade level; the owner policies for insert, update and delete stay.
drop policy if exists "study sets shared read" on public.study_sets;
create policy "study sets shared read" on public.study_sets for select to authenticated
    using (shared and user_id <> auth.uid() and public.shares_grade_with(user_id));

-- ---------------------------------------------------------------------------
-- 7) Schedules: a teacher changes only their own; administrators change anyone's
-- ---------------------------------------------------------------------------
-- Older rows have only the teacher's name.
create or replace function public.owns_schedule(p_teacher uuid, p_name text)
returns boolean language sql stable security definer set search_path = public as $$
    select public.is_admin() or p_teacher = auth.uid()
        or (p_teacher is null and p_name = (select full_name from public.profiles where id = auth.uid()));
$$;
revoke all on function public.owns_schedule(uuid, text) from public, anon;
grant execute on function public.owns_schedule(uuid, text) to authenticated;

drop policy if exists "schedules own insert" on public.schedules;
create policy "schedules own insert" on public.schedules as restrictive for insert to authenticated
    with check (public.owns_schedule(teacher_id, teacher_name));
drop policy if exists "schedules own update" on public.schedules;
create policy "schedules own update" on public.schedules as restrictive for update to authenticated
    using (public.owns_schedule(teacher_id, teacher_name)) with check (public.owns_schedule(teacher_id, teacher_name));
drop policy if exists "schedules own delete" on public.schedules;
create policy "schedules own delete" on public.schedules as restrictive for delete to authenticated
    using (public.owns_schedule(teacher_id, teacher_name));
