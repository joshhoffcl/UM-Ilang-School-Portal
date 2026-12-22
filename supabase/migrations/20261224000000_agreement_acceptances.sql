-- Who accepted the Disclaimer, Rules and Regulations, and User Agreement, which version, and when.
-- Rows are written only by accept_agreement(): the server decides the account and the time, and refuses any
-- version but the current one. Nobody can edit or delete a record through the website.
--
-- To publish a new version: change the text and version in src/features/auth/guidelines.js, and add a migration that
-- repeats current_agreement_version() with the same new version. Everyone is then asked to accept once more.

create or replace function public.current_agreement_version()
returns text language sql immutable set search_path = public as $$
    select '2026-12-22'::text;
$$;
revoke all on function public.current_agreement_version() from public, anon;
grant execute on function public.current_agreement_version() to authenticated;

create table if not exists public.agreement_acceptances (
    user_id uuid not null references auth.users(id) on delete cascade,
    version text not null,
    accepted_at timestamptz not null default now(),
    primary key (user_id, version) -- one record per person and version
);

alter table public.agreement_acceptances enable row level security;
revoke all on public.agreement_acceptances from public, anon, authenticated;
grant select on public.agreement_acceptances to authenticated;

drop policy if exists "agreement own read" on public.agreement_acceptances;
create policy "agreement own read" on public.agreement_acceptances for select to authenticated
    using (user_id = auth.uid());

-- Records that the signed-in user accepts the current version. Accepting again keeps the first record.
create or replace function public.accept_agreement(p_version text)
returns void language plpgsql security definer set search_path = public as $$
begin
    if auth.uid() is null then
        raise exception 'Sign in first.' using errcode = '42501';
    end if;
    if p_version is distinct from public.current_agreement_version() then
        raise exception 'This is not the current version of the agreement.' using errcode = '22023';
    end if;
    insert into agreement_acceptances (user_id, version) values (auth.uid(), p_version)
    on conflict (user_id, version) do nothing;
end;
$$;
revoke all on function public.accept_agreement(text) from public, anon;
grant execute on function public.accept_agreement(text) to authenticated;
