-- Orders are priced and checked by the database with the storefront's own rules,
-- and place_order() is the only way to create one. Stock is not checked here:
-- real counts arrive with the stock ledger.

-- ---------- shipping: which region each governorate belongs to ----------
-- shipping_zones.fee is unused; the price is shipping_regions.fee.
alter table shipping_zones add column region_id text references shipping_regions;
update shipping_zones set region_id = case
  when governorate in ('القاهرة','الجيزة','القليوبية') then 'metro'
  when governorate in ('الإسكندرية','البحيرة','الدقهلية','الغربية','المنوفية','كفر الشيخ','الشرقية',
                       'دمياط','بورسعيد','الإسماعيلية','السويس') then 'delta'
  when governorate in ('الفيوم','بني سويف','المنيا','أسيوط','سوهاج','قنا','الأقصر','أسوان') then 'upper'
  else 'frontier' end;
alter table shipping_zones alter column region_id set not null;

alter table orders
  add column request_id uuid unique,               -- the same request sent twice is one order
  add column payment text not null default 'cod' check (payment in ('cod','deposit','agreed'));

alter table order_items
  add column config jsonb not null default '{}',
  add column design jsonb not null default '{}',
  add column layout jsonb not null default '{}';

-- ---------- price of one line ----------
-- Mirrors computePrice() in js/pure.js. The arithmetic is double precision with
-- floor(x + 0.5) on purpose: it rounds exactly as the browser's Math.round does.
create function line_price(p_product text, p_fabric text, p_method text, p_places text[],
                           p_size text, p_qty int, out unit int, out total int)
language plpgsql stable set search_path = public as $$
declare
  v_base int; v_add int; v_method int; v_prints int; v_offer int; v_tier int; v_before int; v_gross int;
begin
  select price into v_base from products where slug = p_product;
  select add_price into v_add from fabrics where id = p_fabric;
  select price into v_method from print_methods where id = p_method;
  -- a sleeve print is always A6
  select coalesce(sum(floor(v_method::float8 * s.mult::float8 + 0.5)), 0)::int into v_prints
    from unnest(p_places) as pl
    join print_sizes s on s.id = case when pl = 'sleeve' then 'a6' else lower(p_size) end;
  select pct into v_offer from offers where active and (scope = 'all' or scope = p_product);
  v_before := v_base + v_add + v_prints;
  unit := v_before - floor((v_before * coalesce(v_offer, 0)) / 100.0::float8 + 0.5)::int;
  v_gross := unit * p_qty;
  select pct into v_tier from qty_tiers where min_qty <= p_qty order by min_qty desc limit 1;
  total := v_gross - floor((v_gross * coalesce(v_tier, 0)) / 100.0::float8 + 0.5)::int;
end $$;

-- ---------- what a customer may store about a design ----------
-- Only known fields in known shapes are kept: the admin page draws these.
create function clean_design(d jsonb, p_admin boolean) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_kind text := d ->> 'kind';
  v_text text := btrim(coalesce(d ->> 'text', ''));
begin
  if v_kind = 'library' and coalesce(d ->> 'id', '') ~ '^[a-z0-9]{1,20}$' then
    return jsonb_build_object('kind', v_kind, 'id', d ->> 'id');
  elsif v_kind = 'text' and length(v_text) between 1 and 24
        and coalesce(d ->> 'font', '') ~ '^[a-z0-9]{1,10}$'
        and coalesce(d ->> 'color', '') ~ '^[a-z0-9]{1,10}$' then
    return jsonb_build_object('kind', v_kind, 'text', v_text, 'font', d ->> 'font', 'color', d ->> 'color');
  elsif v_kind = 'upload' and coalesce(d ->> 'file', '') ~ '^uploads/[0-9a-f-]{36}\.(jpg|png|webp)$' then
    if not exists (select 1 from storage.objects where bucket_id = 'designs' and name = d ->> 'file') then
      raise exception 'missing_file';
    end if;
    return jsonb_build_object('kind', v_kind, 'file', d ->> 'file');
  elsif v_kind = 'manual' and p_admin then
    return jsonb_build_object('kind', v_kind);
  end if;
  raise exception 'bad_design';
end $$;

create function clean_number(j jsonb, lo numeric, hi numeric, fallback numeric) returns numeric
language sql immutable set search_path = public as $$
  select case when jsonb_typeof(j) = 'number'
              then least(hi, greatest(lo, (j #>> '{}')::numeric)) else fallback end
$$;

create function clean_point(p jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select case when jsonb_typeof(p -> 'x') = 'number' and jsonb_typeof(p -> 'y') = 'number'
              then jsonb_build_object('x', clean_number(p -> 'x', -1000, 1000, 0),
                                      'y', clean_number(p -> 'y', -1000, 1000, 0)) end
$$;

create function clean_layout(l jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select jsonb_build_object(
    'scale', clean_number(l -> 'scale', 0.5, 1, 1),
    'rot', clean_number(l -> 'rot', -45, 45, 0),
    'pos', jsonb_build_object('front', clean_point(l -> 'pos' -> 'front'),
                              'back', clean_point(l -> 'pos' -> 'back')))
$$;

-- ---------- one checked and priced line ----------
create function order_line(it jsonb, p_admin boolean) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p products; f fabrics; c colors; m print_methods;
  v_places text[]; v_size text := coalesce(it ->> 'print_size', ''); v_qty int;
  v_design jsonb; v_price record;
begin
  if coalesce(it ->> 'qty', '') !~ '^[1-9][0-9]{0,2}$' then raise exception 'bad_qty'; end if;
  v_qty := (it ->> 'qty')::int;
  if v_qty > 500 then raise exception 'bad_qty'; end if;

  select * into p from products
   where slug = it ->> 'product' and active and available and price is not null;
  if not found then raise exception 'unavailable'; end if;
  select * into f from fabrics where id = it ->> 'fabric' and available and id = any (p.fabric_ids);
  if not found then raise exception 'unavailable:%', p.name; end if;
  select * into c from colors where id = it ->> 'color';
  if not found or coalesce(it ->> 'size', '') not in ('S','M','L','XL','XXL') then
    raise exception 'unavailable:%', p.name;
  end if;

  if coalesce(jsonb_typeof(it -> 'placements'), '') <> 'array' then raise exception 'bad_print'; end if;
  select array_agg(x) into v_places from jsonb_array_elements_text(it -> 'placements') x;
  if v_places is null or cardinality(v_places) > 3
     or not v_places <@ array['chest','back','sleeve']
     or cardinality(v_places) <> (select count(distinct x) from unnest(v_places) x)
     or not exists (select 1 from print_sizes where upper(id) = v_size and mult is not null) then
    raise exception 'bad_print';
  end if;

  v_design := clean_design(it -> 'design', p_admin);

  -- the same print rules as methodBlockReason() in js/pure.js
  select * into m from print_methods
   where id = it ->> 'method' and active and available and price is not null;
  if not found
     or (m.id = 'sub' and not (f.polyester and c.light))
     or (m.id = 'screen' and v_qty < (select screen_min_qty from settings))
     or (m.id = 'emb' and v_design ->> 'kind' = 'upload') then
    raise exception 'method_rule:%', coalesce(m.name, '');
  end if;

  select * into v_price from line_price(p.slug, f.id, m.id, v_places, v_size, v_qty);

  return jsonb_build_object(
    'product_slug', p.slug, 'product_name', p.name, 'color_name', c.name, 'size', it ->> 'size',
    'qty', v_qty, 'unit_price', v_price.unit, 'line_total', v_price.total,
    'config', jsonb_build_object('productId', p.slug, 'fabricId', f.id, 'colorId', c.id,
      'size', it ->> 'size', 'methodId', m.id, 'placements', to_jsonb(v_places),
      'printSize', v_size, 'qty', v_qty),
    'design', v_design,
    'layout', clean_layout(it -> 'layout'),
    'prints', jsonb_build_array(jsonb_build_object('method', m.name, 'fabric', f.name,
      'places', to_jsonb(v_places), 'size', v_size)));
end $$;

-- ---------- the order ----------
create function order_summary(o orders) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('order_no', o.order_no, 'subtotal', o.subtotal, 'discount', o.discount,
    'shipping', o.shipping, 'total', o.total, 'deposit_due', o.deposit_due, 'payment', o.payment,
    'coupon', o.coupon_code)
$$;

create function place_order(payload jsonb) returns jsonb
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
  v_custom boolean := false; v_payment text; v_deposit int := 0;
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
    v_custom := v_custom or line -> 'design' ->> 'kind' in ('upload', 'text');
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
    select ceil(v_total * deposit_percent / 100.0)::int into v_deposit from settings;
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

-- ---------- status ----------
create or replace function set_order_status(p_order uuid, p_status order_status, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  update orders set status = p_status where id = p_order;
  if not found then raise exception 'not_found'; end if;
  insert into order_events (order_id, status, note) values (p_order, p_status, left(coalesce(p_note, ''), 300));
end $$;

-- ---------- access ----------
-- Everything above is internal except place_order().
revoke all on function line_price(text, text, text, text[], text, int) from public, anon, authenticated;
revoke all on function clean_design(jsonb, boolean) from public, anon, authenticated;
revoke all on function clean_number(jsonb, numeric, numeric, numeric) from public, anon, authenticated;
revoke all on function clean_point(jsonb) from public, anon, authenticated;
revoke all on function clean_layout(jsonb) from public, anon, authenticated;
revoke all on function order_line(jsonb, boolean) from public, anon, authenticated;
revoke all on function order_summary(orders) from public, anon, authenticated;
revoke all on function place_order(jsonb) from public;
grant execute on function place_order(jsonb) to anon, authenticated;
