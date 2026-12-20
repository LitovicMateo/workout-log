-- Workout Log schema. Run once in the Supabase SQL editor.
-- Every table: client-generated uuid, owner, sync columns, owner-only RLS.
-- Units: kg, m, s, g, kcal.

create extension if not exists moddatetime schema extensions;

create table profile (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  sex text check (sex in ('male','female')),
  birth_date date, height_cm numeric(5,1),
  kcal_target int, protein_g int, carbs_g int, fat_g int,
  bike_efficiency numeric(3,2) not null default 0.24,
  units text not null default 'metric' check (units in ('metric','imperial')),
  updated_at timestamptz not null default now(), deleted_at timestamptz
);

create table body_metrics (
  id uuid primary key, user_id uuid not null default auth.uid() references auth.users on delete cascade,
  measured_on date not null, weight_kg numeric(5,2) not null, body_fat_pct numeric(4,1),
  updated_at timestamptz not null default now(), deleted_at timestamptz
);

create table foods (
  id uuid primary key, user_id uuid not null default auth.uid() references auth.users on delete cascade,
  source text not null check (source in ('off','custom')),
  barcode text, name text not null, brand text, image_url text,
  kcal_100g numeric, protein_100g numeric, carbs_100g numeric, sugars_100g numeric,
  fat_100g numeric, sat_fat_100g numeric, fiber_100g numeric, salt_100g numeric,
  portions jsonb not null default '[]',   -- [{"label":"1 cup","g":170}]
  off_raw jsonb,
  updated_at timestamptz not null default now(), deleted_at timestamptz,
  unique (user_id, barcode)
);

create table food_log (
  id uuid primary key, user_id uuid not null default auth.uid() references auth.users on delete cascade,
  eaten_at timestamptz not null, log_date date not null,
  meal text not null check (meal in ('breakfast','lunch','dinner','snack')),
  food_id uuid references foods, name text not null,
  grams numeric, portion_label text,
  kcal numeric not null, protein_g numeric, carbs_g numeric, fat_g numeric, fiber_g numeric,
  updated_at timestamptz not null default now(), deleted_at timestamptz
);

create table exercises_custom (
  id text primary key, user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null, category text, equipment text,
  primary_muscles text[] not null default '{}', secondary_muscles text[] not null default '{}',
  tracking text not null check (tracking in
    ('weight_reps','reps','weighted_bodyweight','assisted_bodyweight','duration','distance_duration')),
  met numeric, instructions text[],
  updated_at timestamptz not null default now(), deleted_at timestamptz
);

create table routines (
  id uuid primary key, user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null, notes text, position int,
  updated_at timestamptz not null default now(), deleted_at timestamptz
);

create table routine_exercises (
  id uuid primary key, user_id uuid not null default auth.uid() references auth.users on delete cascade,
  routine_id uuid not null references routines on delete cascade,
  exercise_id text not null, position int not null, superset smallint,
  target_sets smallint, target_reps text, target_weight_kg numeric, rest_s int,
  updated_at timestamptz not null default now(), deleted_at timestamptz
);

create table workouts (
  id uuid primary key, user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('strength','bike','walk','other')),
  title text, routine_id uuid references routines,
  started_at timestamptz not null, duration_s int not null,
  rpe smallint check (rpe between 1 and 10),
  body_weight_kg numeric(5,2),
  kcal_gross numeric, kcal_active numeric,
  kcal_method text check (kcal_method in ('met','acsm_walk','bike_console','manual')),
  met numeric, met_code text, notes text,
  updated_at timestamptz not null default now(), deleted_at timestamptz
);

create table workout_exercises (
  id uuid primary key, user_id uuid not null default auth.uid() references auth.users on delete cascade,
  workout_id uuid not null references workouts on delete cascade,
  exercise_id text not null, position int not null, superset smallint, notes text,
  updated_at timestamptz not null default now(), deleted_at timestamptz
);

create table sets (
  id uuid primary key, user_id uuid not null default auth.uid() references auth.users on delete cascade,
  workout_exercise_id uuid not null references workout_exercises on delete cascade,
  position int not null,
  set_type text not null default 'normal' check (set_type in ('warmup','normal','drop','failure')),
  weight_kg numeric, reps int, rpe numeric(3,1), duration_s int, distance_m numeric,
  done boolean not null default true,  -- false while planned but not yet ticked
  updated_at timestamptz not null default now(), deleted_at timestamptz
);

create table cardio (
  workout_id uuid primary key references workouts on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  modality text not null check (modality in ('stationary_bike','walk')),
  distance_m numeric not null, console_kcal numeric,
  avg_watts numeric, avg_speed_kmh numeric,
  level smallint, cadence_rpm smallint, avg_hr smallint,
  elevation_gain_m numeric, steps int,
  updated_at timestamptz not null default now(), deleted_at timestamptz
);

-- Owner-only access, server-side updated_at, and an index for incremental sync.
do $$ declare t text; begin
  foreach t in array array['profile','body_metrics','foods','food_log','exercises_custom',
    'routines','routine_exercises','workouts','workout_exercises','sets','cardio'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy owner_all on public.%I for all to authenticated
      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('create trigger touch before update on public.%I for each row
      execute procedure extensions.moddatetime(updated_at)', t);
    execute format('create index on public.%I (user_id, updated_at)', t);
    -- Explicit grants, so access never depends on the project's default privileges.
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- Foreign-key indexes, for cascade deletes and joins.
create index food_log_food_id_idx on public.food_log (food_id);
create index routine_exercises_routine_id_idx on public.routine_exercises (routine_id);
create index sets_workout_exercise_id_idx on public.sets (workout_exercise_id);
create index workout_exercises_workout_id_idx on public.workout_exercises (workout_id);
create index workouts_routine_id_idx on public.workouts (routine_id);


-- Favorite foods and saved meals (same as migrations/004_meals_favorites.sql).
alter table public.foods add column if not exists favorite boolean not null default false;

create table if not exists public.recipes (
  id uuid primary key, user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null, notes text, position int,
  updated_at timestamptz not null default now(), deleted_at timestamptz
);

create table if not exists public.recipe_items (
  id uuid primary key, user_id uuid not null default auth.uid() references auth.users on delete cascade,
  recipe_id uuid not null references public.recipes on delete cascade,
  food_id uuid not null references public.foods,
  position int not null, grams numeric not null check (grams > 0), portion_label text,
  updated_at timestamptz not null default now(), deleted_at timestamptz
);

alter table public.food_log
  add column if not exists recipe_id uuid references public.recipes on delete set null,
  add column if not exists items jsonb;  -- [{"food_id","name","grams","portion_label","kcal","protein_g",…}]

do $$ declare t text; begin
  foreach t in array array['recipes','recipe_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy owner_all on public.%I for all to authenticated
      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('create trigger touch before update on public.%I for each row
      execute procedure extensions.moddatetime(updated_at)', t);
    execute format('create index on public.%I (user_id, updated_at)', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

create index if not exists recipe_items_recipe_id_idx on public.recipe_items (recipe_id);
create index if not exists recipe_items_food_id_idx on public.recipe_items (food_id);
create index if not exists food_log_recipe_id_idx on public.food_log (recipe_id);

-- Cooking steps for a saved meal, shown on its recipe page.
-- [{"text": "Preheat the oven to 180 °C", "bake": true}, …]; null when it has none.
alter table public.recipes add column if not exists steps jsonb;

-- Tags on a saved meal or recipe ("simple", "breakfast", "christmas"…); null when none.
alter table public.recipes add column if not exists tags text[];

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
