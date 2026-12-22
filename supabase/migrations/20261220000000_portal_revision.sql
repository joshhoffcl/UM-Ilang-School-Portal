-- Portal revision: new permissions, the administrator alone decides who posts, private report recipients.
--
-- 1) Permission keys: classes.access replaces assignments.post; new announcements.school, schedule_changes.post
--    and lost_found.review. Students no longer post by default.
-- 2) Classes: without classes.access nobody reads class content.
-- 3) Posts: the administrator's permission decides for students (class_members.can_assignments and
--    can_announcements are no longer used).
-- 4) Schedule changes: their own permission; permitted students post for their own section only.
-- 5) Lost and Found: reporting and reviewing are separate.
-- 6) Reports: sent to a chosen teacher or to any staff; only the chosen teacher and moderators read the former.

-- ---------------------------------------------------------------------------
-- 1) Permissions
-- ---------------------------------------------------------------------------
-- Keep in step with PERMISSIONS in logic.js (tests/logic.test.js compares them).
create or replace function public.perm_default(p_role text, p_key text)
returns boolean language sql immutable set search_path = public as $$
    select case
        when p_role = 'teacher' then p_key = any (array[
            'announcements.post', 'announcements.school', 'classes.access', 'events.manage', 'lost_found.post',
            'reports.submit', 'reports.review', 'schedules.manage', 'schedule_changes.post', 'students.manage', 'tutoring.post'])
        when p_role = 'student' then p_key = any (array[
            'classes.access', 'lost_found.post', 'reports.submit', 'tutoring.post'])
        else false
    end;
$$;

-- Whether any given account has a permission (has_perm is this for the signed-in user).
create or replace function public.perm_for(p_user uuid, p_key text)
returns boolean language sql stable security definer set search_path = public as $$
    select coalesce((
        select case
            when p.is_admin then true
            when p.permissions ? p_key then (p.permissions ->> p_key)::boolean
            else public.perm_default(p.role, p_key)
        end
        from public.profiles p
        where p.id = p_user
    ), false);
$$;
revoke all on function public.perm_for(uuid, text) from public, anon, authenticated;

create or replace function public.has_perm(p_key text)
returns boolean language sql stable security definer set search_path = public as $$
    select public.perm_for(auth.uid(), p_key);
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
                     'students.manage', 'tutoring.post') then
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

-- Existing settings. A teacher barred from announcements stays barred from school-wide ones; current
-- moderators keep approving Lost and Found; keys that no longer apply are dropped.
update public.profiles set permissions = permissions || '{"announcements.school": false}'::jsonb
where role = 'teacher' and permissions ->> 'announcements.post' = 'false';
update public.profiles set permissions = permissions || '{"lost_found.review": true}'::jsonb
where role = 'teacher' and can_moderate;
update public.profiles set permissions = permissions - 'assignments.post' where permissions ? 'assignments.post';
update public.profiles set permissions = permissions - 'reports.submit' where role = 'teacher' and permissions ? 'reports.submit';

-- ---------------------------------------------------------------------------
-- 2) Classes
-- ---------------------------------------------------------------------------
-- Every class policy and function goes through these, so the permission is checked here once.
create or replace function public.is_class_member(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
    select has_perm('classes.access')
        and exists (select 1 from class_members m where m.class_id = cid and m.student_id = auth.uid());
$$;

create or replace function public.is_class_teacher(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
    select has_perm('classes.access') and (
        exists (select 1 from classes c where c.id = cid and c.owner_id = auth.uid())
        or exists (select 1 from class_teachers t where t.class_id = cid and t.teacher_id = auth.uid())
        or exists (select 1 from subjects s join subject_classes sc on sc.subject_id = s.id
                   where sc.class_id = cid and s.teacher_id = auth.uid())
    );
$$;

-- Attendance officers are class members too, so they need the permission as well.
create or replace function public.can_mark_attendance(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
    select is_class_teacher(cid) or (is_class_member(cid) and exists (
        select 1 from class_members m
        where m.class_id = cid and m.student_id = auth.uid() and m.is_officer and m.can_attendance
    ));
$$;

-- Policies that check the owner or the student directly.
drop policy if exists "classes perm" on public.classes;
create policy "classes perm" on public.classes as restrictive for all to authenticated
    using (public.has_perm('classes.access')) with check (public.has_perm('classes.access'));
drop policy if exists "subjects perm" on public.subjects;
create policy "subjects perm" on public.subjects as restrictive for all to authenticated
    using (public.has_perm('classes.access')) with check (public.has_perm('classes.access'));
drop policy if exists "attendance perm" on public.attendance;
create policy "attendance perm" on public.attendance as restrictive for all to authenticated
    using (public.has_perm('classes.access')) with check (public.has_perm('classes.access'));

-- Class notifications skip accounts that may not open Classes.
create or replace function public.notify_users(
    p_users uuid[], p_title text, p_message text, p_type text, p_class uuid,
    p_page text, p_ref uuid, p_key text, p_refresh boolean default false
)
returns void language plpgsql security definer set search_path = public as $$
begin
    if p_refresh then
        insert into public.notifications (user_id, title, message, type, class_id, link_page, ref_id, dedupe_key)
        select distinct u, left(p_title, 140), left(p_message, 1000), p_type, p_class, p_page, p_ref, p_key
        from unnest(p_users) u
        where u is not null and (p_class is null or public.perm_for(u, 'classes.access'))
        on conflict (user_id, dedupe_key) do update
            set title = excluded.title, message = excluded.message, is_read = false, created_at = now();
    else
        insert into public.notifications (user_id, title, message, type, class_id, link_page, ref_id, dedupe_key)
        select distinct u, left(p_title, 140), left(p_message, 1000), p_type, p_class, p_page, p_ref, p_key
        from unnest(p_users) u
        where u is not null and (p_class is null or public.perm_for(u, 'classes.access'))
        on conflict (user_id, dedupe_key) do nothing;
    end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3) Posting to a class
-- ---------------------------------------------------------------------------
-- The class's teachers, or a student of the class whom the administrator allows to post.
create or replace function public.can_post_assignments(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
    select is_class_teacher(cid)
        or (not is_teacher() and is_class_member(cid) and has_perm('announcements.post'));
$$;

drop policy if exists "assignments permitted students insert" on public.assignments;
drop policy if exists "assignments perm insert" on public.assignments;
drop policy if exists "assignments perm update" on public.assignments;
drop policy if exists "assignments insert gate" on public.assignments;
create policy "assignments insert gate" on public.assignments as restrictive for insert to authenticated
    with check (public.can_post_assignments(class_id));
drop policy if exists "assignments student edit" on public.assignments;
create policy "assignments student edit" on public.assignments for update to authenticated
    using (created_by = auth.uid() and public.can_post_assignments(class_id))
    with check (created_by = auth.uid() and public.can_post_assignments(class_id));

drop policy if exists "announcements permitted students insert" on public.announcements;
drop policy if exists "announcements perm insert" on public.announcements;
drop policy if exists "announcements insert gate" on public.announcements;
create policy "announcements insert gate" on public.announcements as restrictive for insert to authenticated
    with check (case when class_id is null then public.is_teacher() and public.has_perm('announcements.school')
                     else public.has_perm('announcements.post') and public.can_post_assignments(class_id) end);
drop policy if exists "announcements perm update" on public.announcements;
create policy "announcements perm update" on public.announcements as restrictive for update to authenticated
    using (case when class_id is null then public.has_perm('announcements.school') else public.has_perm('announcements.post') end)
    with check (case when class_id is null then public.has_perm('announcements.school') else public.has_perm('announcements.post') end);
drop policy if exists "announcements student edit" on public.announcements;
create policy "announcements student edit" on public.announcements for update to authenticated
    using (created_by = auth.uid() and class_id is not null and public.can_post_assignments(class_id))
    with check (created_by = auth.uid() and class_id is not null and public.can_post_assignments(class_id)
                and (pinned = false or public.is_teacher()));

-- ---------------------------------------------------------------------------
-- 4) Schedule changes
-- ---------------------------------------------------------------------------
drop policy if exists "schedule_changes perm insert" on public.schedule_changes;
create policy "schedule_changes perm insert" on public.schedule_changes as restrictive for insert to authenticated
    with check (public.has_perm('schedule_changes.post'));
drop policy if exists "schedule_changes perm update" on public.schedule_changes;
create policy "schedule_changes perm update" on public.schedule_changes as restrictive for update to authenticated
    using (public.has_perm('schedule_changes.post'));
drop policy if exists "schedule_changes perm delete" on public.schedule_changes;
create policy "schedule_changes perm delete" on public.schedule_changes as restrictive for delete to authenticated
    using (public.has_perm('schedule_changes.post'));

-- A permitted student: their whole section, or one of their section's classes; never the whole school.
drop policy if exists "changes student add" on public.schedule_changes;
create policy "changes student add" on public.schedule_changes for insert to authenticated
    with check (
        created_by = auth.uid()
        and (section is null or section = public.my_section())
        and case when schedule_id is null then section is not null
                 else exists (select 1 from public.schedules s where s.id = schedule_id and s.section = public.my_section()) end
    );
drop policy if exists "changes student remove" on public.schedule_changes;
create policy "changes student remove" on public.schedule_changes for delete to authenticated
    using (created_by = auth.uid());

-- The notification opens Announcements, where schedule changes are listed now.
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
        'schedule', null, 'announcements', new.id, 'change:' || new.id);
    return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5) Lost and Found
-- ---------------------------------------------------------------------------
-- Items wait for approval unless the person posting them may review.
drop policy if exists "lost found submit" on public.lost_found;
create policy "lost found submit" on public.lost_found for insert to authenticated
    with check (submitted_by = auth.uid()
                and (status = 'pending' or (public.is_teacher() and public.has_perm('lost_found.review'))));

-- Without the review permission the only status change allowed is marking an approved item as returned.
create or replace function public.lost_found_approval_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    if new.status is distinct from old.status
       and not (old.status = 'approved' and new.status = 'returned')
       and auth.uid() is not null
       and not public.has_perm('lost_found.review') then
        raise exception 'Only approved staff can approve or reject items' using errcode = '42501';
    end if;
    return new;
end;
$$;

create or replace function public.notify_lost_found()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    recipients uuid[];
    label text := new.kind || ': ' || new.item;
begin
    if tg_op = 'INSERT' and new.status = 'pending' then
        select array_agg(id) into recipients from public.profiles
        where role = 'teacher' and public.perm_for(id, 'lost_found.review') and id <> new.submitted_by;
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

-- ---------------------------------------------------------------------------
-- 6) Reports
-- ---------------------------------------------------------------------------
-- Who the report was sent to; null means any staff who review reports. Deliberately no foreign key: if that
-- account is deleted the report must stay private to moderators, not become null and open to all staff.
alter table public.reports add column if not exists assigned_to uuid;

-- Staff access to one report, from its assigned_to.
create or replace function public.report_visible(p_assigned uuid)
returns boolean language sql stable security definer set search_path = public as $$
    select is_moderator()
        or (is_teacher() and has_perm('reports.review') and (p_assigned is null or p_assigned = auth.uid()));
$$;
revoke all on function public.report_visible(uuid) from public, anon;
grant execute on function public.report_visible(uuid) to authenticated;

-- Teachers a report can be sent to, the sender's class adviser first.
create or replace function public.report_recipients()
returns table (id uuid, full_name text, title text, is_adviser boolean)
language sql stable security definer set search_path = public as $$
    select p.id, p.full_name, p.title,
           exists (select 1 from class_members m join classes c on c.id = m.class_id
                   where m.student_id = auth.uid() and c.owner_id = p.id) as is_adviser
    from profiles p
    where auth.uid() is not null and p.role = 'teacher' and p.id <> auth.uid() and perm_for(p.id, 'reports.review')
    order by 4 desc, p.full_name;
$$;
revoke all on function public.report_recipients() from public, anon;
grant execute on function public.report_recipients() to authenticated;

create or replace function public.reports_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    if new.assigned_to is not null and not exists (
        select 1 from public.profiles p
        where p.id = new.assigned_to and p.role = 'teacher' and p.id <> auth.uid() and public.perm_for(p.id, 'reports.review')
    ) then
        raise exception 'That teacher cannot receive reports. Choose someone else.' using errcode = '22023';
    end if;
    new.submitted_by := auth.uid();
    new.status := 'New';
    new.response := null;
    new.name_shared_at := null;
    return new;
end;
$$;

drop policy if exists "reports perm insert" on public.reports;
create policy "reports perm insert" on public.reports as restrictive for insert to authenticated
    with check (public.is_teacher() or public.has_perm('reports.submit'));

-- Staff inbox: only what this person may read, without the submitter's id.
create or replace function public.report_list()
returns setof jsonb language sql stable security definer set search_path = public as $$
    select (to_jsonb(r) - 'submitted_by')
        || jsonb_build_object(
            'reporter_name', case when r.is_anonymous then null else p.full_name end,
            'assigned_name', t.full_name)
    from public.reports r
    left join public.profiles p on p.id = r.submitted_by
    left join public.profiles t on t.id = r.assigned_to
    where public.report_visible(r.assigned_to)
    order by r.created_at desc;
$$;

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

    if not public.report_visible(current_row.assigned_to) then
        raise exception 'This report was sent to someone else' using errcode = '42501';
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

create or replace function public.delete_report(p_id text)
returns void language plpgsql security definer set search_path = public as $$
begin
    delete from public.reports
    where id::text = p_id
      and (submitted_by = auth.uid() or public.report_visible(assigned_to));

    if not found then
        raise exception 'Report not found or not allowed';
    end if;
end;
$$;

-- Evidence photos follow their report. A function, because staff cannot select from reports directly.
create or replace function public.report_evidence_visible(p_path text)
returns boolean language sql stable security definer set search_path = public as $$
    select exists (select 1 from reports r
                   where r.evidence_path = p_path and (r.submitted_by = auth.uid() or report_visible(r.assigned_to)));
$$;
revoke all on function public.report_evidence_visible(text) from public, anon;
grant execute on function public.report_evidence_visible(text) to authenticated;

drop policy if exists "report evidence read" on storage.objects;
create policy "report evidence read" on storage.objects for select to authenticated
    using (bucket_id = 'report-evidence' and public.report_evidence_visible(name));

-- The chosen teacher hears about it. Nothing about the sender is included.
create or replace function public.notify_report_sent()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    if new.assigned_to is not null then
        perform public.notify_users(array[new.assigned_to], 'A ' || lower(new.kind) || ' was sent to you', new.subject,
            'report', null, 'reports', new.id, 'report-sent:' || new.id);
    end if;
    return new;
end;
$$;
drop trigger if exists notify_report_sent on public.reports;
create trigger notify_report_sent after insert on public.reports
    for each row execute function public.notify_report_sent();
