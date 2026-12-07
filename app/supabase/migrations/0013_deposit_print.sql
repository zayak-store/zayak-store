-- The deposit (owner, 2026-12-07): a ready piece pays the shipping fee; a piece printed with the
-- customer's own artwork pays its print price + the shipping fee. depositFor() in js/pure.js does
-- the same sum. The rest is paid on delivery.

-- the print part of one piece, the same sum as in line_price() (a sleeve print is always A6)
create function line_print(p_method text, p_places text[], p_size text) returns int
language sql stable set search_path = public as $$
  select coalesce(sum(floor(m.price::float8 * s.mult::float8 + 0.5)), 0)::int
    from print_methods m
    cross join unnest(p_places) as pl
    join print_sizes s on s.id = case when pl = 'sleeve' then 'a6' else lower(p_size) end
   where m.id = p_method
$$;
revoke all on function line_print(text, text[], text) from public, anon, authenticated;

create or replace function place_order(payload jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_admin boolean := is_admin();
  v_request uuid;
  v_name text := btrim(coalesce(payload -> 'customer' ->> 'name', ''));
  v_phone text := coalesce(payload -> 'customer' ->> 'phone', '');
  v_gov text := coalesce(payload -> 'customer' ->> 'gov', '');
  v_addr text := btrim(coalesce(payload -> 'customer' ->> 'address', ''));
  v_code text := upper(btrim(coalesce(payload ->> 'coupon', '')));
  v_lines jsonb := '[]'; it jsonb; line jsonb; cp coupons; o orders;
  v_ship int; v_subtotal int := 0; v_discount int := 0; v_base int; v_total int;
  v_custom boolean := false; v_payment text; v_deposit int := 0; v_print_due int := 0;
  v_today date := (now() at time zone 'Africa/Cairo')::date;
begin
  if coalesce(payload ->> 'request_id', '') !~
     '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'bad_request';
  end if;
  v_request := (payload ->> 'request_id')::uuid;
  select * into o from orders where request_id = v_request and phone = v_phone;
  if found then return order_summary(o); end if;

  if length(v_name) not between 2 and 80 then raise exception 'bad_name'; end if;
  if v_phone !~ '^01[0125][0-9]{8}$' then raise exception 'bad_phone'; end if;
  select r.fee into v_ship from shipping_zones z join shipping_regions r on r.id = z.region_id
   where z.governorate = v_gov and z.active;
  if not found then raise exception 'bad_governorate'; end if;
  if length(v_addr) > 300 or (not v_admin and length(v_addr) < 8) then raise exception 'bad_address'; end if;

  if not v_admin and (
       (select count(*) from orders where phone = v_phone and created_at > now() - interval '1 hour') >= 5
    or (select count(*) from orders where source = 'web' and created_at > now() - interval '1 hour') >= 60) then
    raise exception 'too_many';
  end if;

  if coalesce(jsonb_typeof(payload -> 'items'), '') <> 'array' then raise exception 'bad_items'; end if;
  if jsonb_array_length(payload -> 'items') not between 1 and 30 then raise exception 'bad_items'; end if;
  for it in select * from jsonb_array_elements(payload -> 'items') loop
    line := order_line(it, v_admin);
    v_subtotal := v_subtotal + (line ->> 'line_total')::int;
    if line -> 'design' ->> 'kind' in ('upload', 'text') then
      v_custom := true;
      v_print_due := v_print_due + line_print(line -> 'config' ->> 'methodId',
        array(select jsonb_array_elements_text(line -> 'config' -> 'placements')),
        line -> 'config' ->> 'printSize') * (line ->> 'qty')::int;
    end if;
    v_lines := v_lines || line;
  end loop;

  if v_code <> '' then
    select * into cp from coupons where code = v_code for update;
    if not found or not cp.active or v_today < cp.starts_on or v_today > cp.ends_on
       or (cp.max_uses is not null and cp.used >= cp.max_uses) then
      raise exception 'bad_coupon';
    end if;
    select coalesce(sum((l ->> 'line_total')::int), 0) into v_base from jsonb_array_elements(v_lines) l
     where cp.scope = 'all' or l ->> 'product_slug' = cp.scope;
    if v_base <= 0 then raise exception 'bad_coupon'; end if;
    v_discount := case cp.kind
      when 'percent' then floor((v_base * least(100, cp.value)) / 100.0::float8 + 0.5)::int
      else least(cp.value, v_base) end;
  end if;

  v_total := v_subtotal - v_discount + v_ship;
  -- a customer is only charged a total the page showed them
  if (not v_admin or payload ->> 'expected_total' is not null)
     and payload ->> 'expected_total' is distinct from v_total::text then
    raise exception 'price_changed';
  end if;

  v_payment := case
    when v_admin and payload ->> 'payment' = 'agreed' then 'agreed'
    when v_custom or payload ->> 'payment' = 'deposit' then 'deposit'
    else 'cod' end;
  if v_payment = 'deposit' then
    select least(v_total, v_ship * deposit_trips + v_print_due) into v_deposit from settings;
  end if;

  insert into orders (request_id, customer_name, phone, governorate, address, notes, source,
                      subtotal, discount, shipping, total, deposit_due, coupon_code, payment)
  values (v_request, v_name, v_phone, v_gov, v_addr, left(coalesce(payload -> 'customer' ->> 'notes', ''), 500),
          case when v_admin then 'manual' else 'web' end,
          v_subtotal, v_discount, v_ship, v_total, v_deposit,
          case when v_code <> '' then v_code end, v_payment)
  returning * into o;

  insert into order_items (order_id, product_name, color_name, size, qty, unit_price, prints, line_total,
                           config, design, layout)
  select o.id, l ->> 'product_name', l ->> 'color_name', l ->> 'size', (l ->> 'qty')::int,
         (l ->> 'unit_price')::int, l -> 'prints', (l ->> 'line_total')::int,
         l -> 'config', l -> 'design', l -> 'layout'
    from jsonb_array_elements(v_lines) l;
  insert into order_events (order_id, status) values (o.id, 'new');
  if v_code <> '' then update coupons set used = used + 1 where code = v_code; end if;

  return order_summary(o);
end $$;
