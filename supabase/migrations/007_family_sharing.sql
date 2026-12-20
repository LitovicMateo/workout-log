-- Family sharing: foods (favorites included), recipes and their ingredients become one
-- library that everyone in public.family can see and edit. Everything else (food log,
-- workouts, cardio, body, profile) stays private to its owner.
--
-- Add a person after creating their login (Authentication → Users → Add user):
--   insert into public.family (user_id) select id from auth.users where email = '<their email>';

create table if not exists public.family (
  user_id uuid primary key references auth.users on delete cascade,
  added_at timestamptz not null default now()
);
-- Managed from the dashboard or SQL only: no policies, so the app can't read or change it.
alter table public.family enable row level security;
revoke all on public.family from anon, authenticated;

-- Everyone who has an account now is family.
insert into public.family (user_id) select id from auth.users on conflict do nothing;

-- The check lives in a schema the API doesn't expose, so it can't be called as /rpc.
-- Security definer so policies can use the list without anyone being able to read it.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.in_family() returns boolean
  language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.family where user_id = (select auth.uid())) $$;
revoke execute on function private.in_family() from public, anon;
grant execute on function private.in_family() to authenticated;

-- Your own rows as before, plus everyone's rows if you're family.
do $$ declare t text; begin
  foreach t in array array['foods','recipes','recipe_items'] loop
    execute format('drop policy if exists owner_all on public.%I', t);
    execute format('drop policy if exists family_all on public.%I', t);
    execute format('create policy family_all on public.%I for all to authenticated
      using (user_id = (select auth.uid()) or (select private.in_family()))
      with check (user_id = (select auth.uid()) or (select private.in_family()))', t);
    -- Pull reads these tables by updated_at across owners now.
    execute format('create index if not exists %I on public.%I (updated_at)', t || '_updated_at_idx', t);
  end loop;
end $$;
