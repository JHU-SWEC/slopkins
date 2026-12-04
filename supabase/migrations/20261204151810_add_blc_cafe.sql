-- Adds the BLC cafe (Daily Grind, in Brody Learning Commons) as a fourth hall
-- (mirrors lib/halls.ts). Its menu comes from the cafe's Square Online store
-- (lib/square-menu.ts), not Nutrislice, but it reuses the same tables:
--
-- * nutrislice_menus: one row per tab, under the made-up school slug
--   'square-blccafe', so the log action can find the hall and record menu_items.
-- * dishes.nutrislice_food_id: cafe products get a negative id hashed from
--   their Square product id. Nutrislice food ids are positive, so they never
--   collide.

insert into public.dining_halls (slug, name)
values ('blc', 'BLC')
on conflict (slug) do nothing;

insert into public.nutrislice_menus (dining_hall_id, school_slug, menu_type_slug, meal, label)
select h.id, 'square-blccafe', m.menu_type_slug, null, m.label
from (
  values
    ('blc-food', 'Food'),
    ('blc-drinks', 'Drinks'),
    ('blc-snacks', 'Snacks')
) as m (menu_type_slug, label)
join public.dining_halls h on h.slug = 'blc'
on conflict (school_slug, menu_type_slug) do nothing;

comment on column public.dishes.nutrislice_food_id is
  'Nutrislice food id (positive), or a negative id hashed from a Square product id for the BLC cafe (lib/square-menu.ts).';
