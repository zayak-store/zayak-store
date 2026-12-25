-- The customer can now move the sleeve print too, so its place is kept with the order.
-- x is the angle around the arm (-180..180, 0 = outward), y the way down it (0 = shoulder, 100 = cuff).
-- Orders without it keep the exact layout they had. Put this live BEFORE the site that sends it.
create or replace function clean_layout(l jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select jsonb_build_object(
    'scale', clean_number(l -> 'scale', 0.5, 1, 1),
    'rot', clean_number(l -> 'rot', -45, 45, 0),
    'pos', jsonb_build_object('front', clean_point(l -> 'pos' -> 'front'),
                              'back', clean_point(l -> 'pos' -> 'back'))
           || case when clean_point(l -> 'pos' -> 'sleeve') is null then '{}'::jsonb
                   else jsonb_build_object('sleeve', clean_point(l -> 'pos' -> 'sleeve')) end)
$$;
