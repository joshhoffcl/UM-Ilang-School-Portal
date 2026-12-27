-- Student emails for administrators only.
--
-- student_directory() (the Student Accounts page) gave every teacher every student's email. Settings > Privacy says an
-- email is for administrators only, so the database now keeps to that. No table or row changes.
--
--  1) email is filled in for administrators and empty for everyone else.
--  2) username is new: what the student types to sign in, for accounts that sign in with a username. Teachers still need
--     it when a student forgets it. It is empty for accounts that sign in with a real email.
--  3) The list needs the students.manage permission, like its page and move_student(). Before, a teacher whose
--     permission was taken away could still ask the database for it.
--
-- A page that was open before this update keeps working; it shows an empty email.

-- Dropped first: "create or replace" cannot add a column to what a function returns.
drop function if exists public.student_directory();
create function public.student_directory()
returns table (user_id uuid, full_name text, student_id text, section text, email text, username text)
language sql stable security definer set search_path = public as $$
    select p.id, p.full_name, p.student_id, p.section,
           case when public.is_admin() then u.email::text end,
           -- Keep in step with LOGIN_DOMAIN in src/shared/utils/logic.js.
           case when u.email like '%@students.educentral.invalid' then split_part(u.email::text, '@', 1) end
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.role = 'student' and public.is_teacher() and public.has_perm('students.manage')
    order by p.section, p.full_name;
$$;
revoke all on function public.student_directory() from public, anon;
grant execute on function public.student_directory() to authenticated;
