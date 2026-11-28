-- Coupons take the shape the admin page edits (start day, end day, product scope),
-- and visitors can check one code at a time without being able to list them.

-- The old order function priced a different catalog; place_order() replaces it (0007).
drop function checkout(jsonb, boolean);

alter table coupons
  drop column expires_at,
  drop column min_subtotal,
  add column starts_on date not null default current_date,
  add column ends_on date not null default '2027-12-31',
  add column scope text not null default 'all',     -- 'all' or a product slug
  add constraint coupons_code_format check (code ~ '^[A-Z0-9]{3,16}$'),
  add constraint coupons_dates check (ends_on >= starts_on),
  add constraint coupons_max_uses check (max_uses > 0);   -- null = unlimited

insert into coupons (code, kind, value, starts_on, ends_on, max_uses, scope) values
  ('ZAYAK10',  'percent', 10, '2026-01-01', '2027-12-31', 500, 'all'),
  ('HOODIE50', 'fixed',   50, '2026-01-01', '2027-12-31', 100, 'hoodie')
on conflict (code) do nothing;

create function coupon_info(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('code', code, 'type', kind, 'value', value,
           'start', starts_on, 'end', ends_on, 'limit', coalesce(max_uses, 0),
           'used', used, 'active', active, 'scope', scope)
    from coupons where code = upper(trim(p_code))
$$;

revoke all on function coupon_info(text) from public;
grant execute on function coupon_info(text) to anon, authenticated;
