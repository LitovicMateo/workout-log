-- Cooking steps for a saved meal, shown on its recipe page.
-- [{"text": "Preheat the oven to 180 °C", "bake": true}, …]; null when it has none.
alter table public.recipes add column if not exists steps jsonb;
