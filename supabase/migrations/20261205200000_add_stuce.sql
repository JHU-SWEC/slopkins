-- Adds the Bloomberg Student Center's food stalls ("Stuce") as a hall (mirrors
-- lib/halls.ts). Their menus are copied by hand from Transact Mobile Ordering
-- into lib/stuce-menu.ts; like the BLC cafe they reuse the Nutrislice tables:
--
-- * nutrislice_menus: one row per stall, under the made-up school slug
--   'transact-bsc'. All seven stalls are seeded now, so adding a stall's tab
--   later needs no migration.
-- * dishes.nutrislice_food_id: stall items get a negative id hashed from the
--   stall and the item's name (stuceFoodId).

insert into public.dining_halls (slug, name)
values ('stuce', 'Stuce')
on conflict (slug) do nothing;

insert into public.nutrislice_menus (dining_hall_id, school_slug, menu_type_slug, meal, label)
select h.id, 'transact-bsc', m.menu_type_slug, null, m.label
from (
  values
    ('bsc-connies', 'Connie''s'),
    ('bsc-lucky-danger', 'Lucky Danger'),
    ('bsc-mos-place', 'Mo''s Place'),
    ('bsc-koshary', 'Koshary'),
    ('bsc-kitsch', 'Kitsch'),
    ('bsc-bento-sushi', 'Bento Sushi'),
    ('bsc-any-day-now', 'Any Day Now')
) as m (menu_type_slug, label)
join public.dining_halls h on h.slug = 'stuce'
on conflict (school_slug, menu_type_slug) do nothing;

comment on column public.dishes.nutrislice_food_id is
  'Nutrislice food id (positive), or a negative id: hashed from a Square product id for the BLC cafe (lib/square-menu.ts), or from a stall and item name for the student center (lib/stuce-menu.ts).';
