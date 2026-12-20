-- Tags on a saved meal or recipe ("simple", "breakfast", "christmas"…), for filtering the
-- Recipes tab. Null when it has none.
alter table public.recipes add column if not exists tags text[];
