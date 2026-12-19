-- Only needed if you ran schema.sql before build step 3 (strength workouts).
-- A fresh schema.sql already includes this column.
alter table public.sets add column if not exists done boolean not null default true;
