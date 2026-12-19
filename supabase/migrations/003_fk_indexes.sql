-- Indexes on foreign keys, for cascade deletes and joins (Supabase performance advisor).
create index if not exists food_log_food_id_idx on public.food_log (food_id);
create index if not exists routine_exercises_routine_id_idx on public.routine_exercises (routine_id);
create index if not exists sets_workout_exercise_id_idx on public.sets (workout_exercise_id);
create index if not exists workout_exercises_workout_id_idx on public.workout_exercises (workout_id);
create index if not exists workouts_routine_id_idx on public.workouts (routine_id);
