-- Study sets a teacher or administrator shares can be read by every signed-in account.
-- Students' shared sets stay limited to their own grade level ("study sets shared read"), and only the owner
-- can change or delete a set: the insert, update and delete policies are not touched.

create or replace function public.is_staff_account(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
    select exists (select 1 from public.profiles where id = p_user and (role = 'teacher' or is_admin));
$$;
revoke all on function public.is_staff_account(uuid) from public, anon;
grant execute on function public.is_staff_account(uuid) to authenticated;

drop policy if exists "study sets staff shared read" on public.study_sets;
create policy "study sets staff shared read" on public.study_sets for select to authenticated
    using (shared and public.is_staff_account(user_id));
