-- Favorite foods and saved meals (a named list of ingredients with amounts).
-- Logging a meal makes one food_log entry: recipe_id points at the meal, and
-- items keeps what was eaten that time, so editing the meal later never
-- changes past days.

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
