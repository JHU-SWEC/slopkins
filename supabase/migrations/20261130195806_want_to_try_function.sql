-- get_want_to_try: a profile's whole Want to Try tab in one call.
--
-- The app used to read it in four queries, two at a time: dish_alerts and then
-- dish_places for where each dish was last served; saved_plates and then
-- dishes for the names behind each plate's dish_ids. This returns both lists
-- in one round trip, so the profile's tabs load sooner.
--
-- Security invoker: the same RLS as reading the tables directly. Both lists
-- are public (see public_want_to_try), and meals RLS still hides deleted posts,
-- so a plate saved from one loses its photo and credit, as before.

create or replace function public.get_want_to_try(p_user_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    -- Dishes bookmarked on menus, newest first, with where each was last served.
    'dishes', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'saved_at', a.created_at,
          'dish', jsonb_build_object(
            'id', d.id,
            'name', d.name,
            'calories', d.calories,
            'rankable', d.rankable,
            'hall_slug', place.hall_slug,
            'station', place.station
          )
        )
        order by a.created_at desc
      )
      from public.dish_alerts a
      join public.dishes d on d.id = a.dish_id
      -- Same as the dish_places view, for one dish (uses menu_items_dish_id_idx).
      left join lateral (
        select h.slug as hall_slug, mi.station
        from public.menu_items mi
        join public.nutrislice_menus nm on nm.id = mi.nutrislice_menu_id
        join public.dining_halls h on h.id = nm.dining_hall_id
        where mi.dish_id = d.id
        order by mi.served_on desc, mi.id desc
        limit 1
      ) place on true
      where a.user_id = p_user_id
    ), '[]'::jsonb),

    -- Plates saved from other people's posts, newest first, dishes in saved order.
    'plates', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', sp.id,
          'meal_id', sp.meal_id,
          'meal', sp.meal,
          'saved_at', sp.created_at,
          'hall', case when h.id is null then null
                  else jsonb_build_object('slug', h.slug, 'name', h.name) end,
          'photo_path', m.photo_path,
          'from', case when p.id is null then null
                  else jsonb_build_object('username', p.username, 'display_name', p.display_name) end,
          'dishes', coalesce((
            select jsonb_agg(jsonb_build_object('id', dd.id, 'name', dd.name) order by x.ord)
            from unnest(sp.dish_ids) with ordinality as x (dish_id, ord)
            join public.dishes dd on dd.id = x.dish_id
          ), '[]'::jsonb)
        )
        order by sp.created_at desc
      )
      from public.saved_plates sp
      left join public.dining_halls h on h.id = sp.dining_hall_id
      left join public.meals m on m.id = sp.meal_id
      left join public.profiles p on p.id = m.user_id
      where sp.user_id = p_user_id
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.get_want_to_try(uuid) from public;
grant execute on function public.get_want_to_try(uuid) to anon, authenticated;
