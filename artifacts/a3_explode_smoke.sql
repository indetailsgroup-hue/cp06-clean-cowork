-- Rolled-back smoke test for explode_recipe_version / explode_recipe.
-- Scenario: a 2-level recipe with TWO paths reaching the SAME ingredient must roll up.
-- Also verifies a non-identity UOM yields explosion_failed with a missing_conversion.
begin;

-- A2 master surface present in this DB: public.ingredient (id, ingredient_code, name, base_unit, is_ccp).
insert into public.ingredient (id, ingredient_code, name, base_unit, is_ccp)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'SMK-FLOUR', 'Flour', 'g', false),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'SMK-SUGAR', 'Sugar', 'g', false)
on conflict (id) do nothing;

-- Parent recipe + a sub-recipe (sub yields 100 g of "dough").
insert into public.recipe (id, brand_scope, name, created_by) values
  ('b0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'Smoke Parent', 'smoke'),
  ('b0000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b1', 'Smoke Sub',    'smoke');

-- Sub-recipe version: yields 100 g, contains 100 g Flour. Create as draft, add the BOM
-- line, then publish (the immutability guard blocks BOM edits on non-draft versions).
insert into public.recipe_version (id, recipe_id, version_number, status, yield_qty, yield_uom, created_by)
values ('c0000000-0000-0000-0000-0000000000a2', 'b0000000-0000-0000-0000-0000000000a2', 1, 'draft', 100, 'g', 'smoke');
insert into public.bom_line (recipe_version_id, component_kind, ingredient_ref, quantity, uom)
values ('c0000000-0000-0000-0000-0000000000a2', 'ingredient', 'aaaaaaaa-0000-0000-0000-000000000001', 100, 'g');
update public.recipe_version
   set status = 'published', effective_date = current_date
 where id = 'c0000000-0000-0000-0000-0000000000a2';

-- Parent draft version: reaches Flour by TWO paths:
--   (1) directly: 50 g Flour
--   (2) via 2 units of the sub-recipe: 2 * (100 g flour / 100 g yield) = 200 g Flour
-- Plus 10 g Sugar directly. Expected rollup: Flour 250 g, Sugar 10 g.
insert into public.recipe_version (id, recipe_id, version_number, status, yield_qty, yield_uom, created_by)
values ('c0000000-0000-0000-0000-0000000000a1', 'b0000000-0000-0000-0000-0000000000a1', 1, 'draft', 1, 'each', 'smoke');
insert into public.bom_line (recipe_version_id, component_kind, ingredient_ref, quantity, uom) values
  ('c0000000-0000-0000-0000-0000000000a1', 'ingredient', 'aaaaaaaa-0000-0000-0000-000000000001', 50, 'g'),
  ('c0000000-0000-0000-0000-0000000000a1', 'ingredient', 'aaaaaaaa-0000-0000-0000-000000000002', 10, 'g');
insert into public.bom_line (recipe_version_id, component_kind, sub_recipe_id, quantity, uom) values
  ('c0000000-0000-0000-0000-0000000000a1', 'sub_recipe', 'b0000000-0000-0000-0000-0000000000a2', 2, 'each');

\echo '--- CASE 1: two-path rollup (expect explosion_ok, Flour=250, Sugar=10) ---'
select jsonb_pretty(public.explode_recipe_version('c0000000-0000-0000-0000-0000000000a1', 'dine_in'));

\echo '--- CASE 1b: explode_recipe delegates to Active_Published_Version of the SUB recipe (expect Flour=100) ---'
select jsonb_pretty(public.explode_recipe('b0000000-0000-0000-0000-0000000000a2', 'dine_in'));

-- Introduce a non-identity UOM leaf to force a missing_conversion (no A2 ConversionRule).
insert into public.bom_line (recipe_version_id, component_kind, ingredient_ref, quantity, uom) values
  ('c0000000-0000-0000-0000-0000000000a1', 'ingredient', 'aaaaaaaa-0000-0000-0000-000000000002', 1, 'kg');

\echo '--- CASE 2: non-identity UOM -> explosion_failed with ALL errors, NO leaves ---'
select jsonb_pretty(public.explode_recipe_version('c0000000-0000-0000-0000-0000000000a1', 'dine_in'));

\echo '--- CASE 3: unknown version -> explosion_failed (fail closed) ---'
select jsonb_pretty(public.explode_recipe_version('dddddddd-0000-0000-0000-000000000099', 'dine_in'));

rollback;
