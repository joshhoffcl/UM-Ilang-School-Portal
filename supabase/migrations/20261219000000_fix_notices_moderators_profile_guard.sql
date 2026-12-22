-- Fixes to 20261211 and 20261218.

-- 1) Notices were cut at 400 characters although the form accepts 1000.
create or replace function public.notify_users(
    p_users uuid[], p_title text, p_message text, p_type text, p_class uuid,
    p_page text, p_ref uuid, p_key text, p_refresh boolean default false
)
returns void language plpgsql security definer set search_path = public as $$
begin
    if p_refresh then
        insert into public.notifications (user_id, title, message, type, class_id, link_page, ref_id, dedupe_key)
        select distinct u, left(p_title, 140), left(p_message, 1000), p_type, p_class, p_page, p_ref, p_key
        from unnest(p_users) u where u is not null
        on conflict (user_id, dedupe_key) do update
            set title = excluded.title, message = excluded.message, is_read = false, created_at = now();
    else
        insert into public.notifications (user_id, title, message, type, class_id, link_page, ref_id, dedupe_key)
        select distinct u, left(p_title, 140), left(p_message, 1000), p_type, p_class, p_page, p_ref, p_key
        from unnest(p_users) u where u is not null
        on conflict (user_id, dedupe_key) do nothing;
    end if;
end;
$$;

-- 2) Administrators can moderate (Lost and Found approvals, escalated reports). They were notified about items
--    to review but refused when they tried.
create or replace function public.is_moderator()
returns boolean language sql stable security definer set search_path = public as $$
    select exists (
        select 1 from public.profiles
        where id = auth.uid() and role = 'teacher' and (can_moderate or is_admin)
    );
$$;

-- 3) Students could change their own section or student ID through the API, and so read another section's
--    schedule. Same guard as 20261218 plus that check; teachers still use set_student_section.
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
        if new.id = auth.uid() and old.role = 'student'
           and (new.section is distinct from old.section or new.student_id is distinct from old.student_id) then
            raise exception 'Ask a teacher to change your section or student ID.' using errcode = '42501';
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
