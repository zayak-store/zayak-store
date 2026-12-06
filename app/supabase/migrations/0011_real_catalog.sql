-- The store sells what exists: two hoodie fits (two more coming soon), their real colours and
-- sizes, one fabric, and print methods as they really are today. The deposit becomes the
-- round-trip shipping fee. Old test products stay in the table, hidden, because old orders refer to them.
-- Migration 0010 (studio) is separate and not applied; this one does not touch it.

alter table colors add column active boolean not null default true;
alter table products
  add column color_ids text[] not null default '{}',   -- colours this product comes in
  add column size_list text[] not null default '{}',   -- sizes this product comes in
  add column coming_soon boolean not null default false;
alter table print_methods add column ask_price boolean not null default false;  -- priced per design: ask on WhatsApp
alter table settings add column deposit_trips int not null default 2 check (deposit_trips between 0 and 4);

-- ---------- colours (hex sampled from the real photos) ----------
insert into colors (id, name, hex, light, sort) values
  ('olive',     'زيتي',     '#4C5231', false, 1),
  ('burgundy',  'برجندي',   '#4B061B', false, 2),
  ('black',     'أسود',     '#17171A', false, 3),
  ('offwhite',  'أوف وايت', '#ECE6D6', true,  4),
  ('petrol',    'بترولي',   '#256265', false, 5),
  ('beige',     'بيج',      '#D9C8A7', true,  6),
  ('brown',     'بني',      '#221A16', false, 7),
  ('babyblue',  'بيبي بلو', '#A1C5ED', true,  8),
  ('champagne', 'شانيه',    '#E3D3B3', true,  9)
on conflict (id) do update set name = excluded.name, hex = excluded.hex, light = excluded.light, sort = excluded.sort, active = true;
update colors set active = false where id in ('white', 'grey', 'navy');

-- ---------- one fabric ----------
insert into fabrics (id, name, add_price, polyester, sort) values ('sponge', 'قطن إسفنجي', 0, false, 1)
  on conflict (id) do update set name = excluded.name, add_price = 0, polyester = false, available = true;
update fabrics set available = false where id <> 'sponge';

-- ---------- products ----------
update products set active = false where slug in ('tee', 'oversize', 'sweat', 'zip-hoodie');
update products set name = 'هودي ريجولار', description = 'هودي قطن إسفنجي دبل كابيشو، تلبيس مريح.', price = 650,
  fabric_ids = '{sponge}', color_ids = '{olive,burgundy,black,offwhite}', size_list = '{M,L,XL,2XL}',
  available = true, coming_soon = false, active = true, sort = 1
 where slug = 'hoodie';
insert into products (slug, name, description, category, price, fabric_ids, color_ids, size_list, available, coming_soon, sort) values
  ('slim',  'هودي سليم فيت', 'هودي قطن إسفنجي دبل كابيشو، تلبيس مظبوط.', 'hoodie', 650, '{sponge}',
     '{petrol,black,beige,brown}', '{L,XL,2XL}', true, false, 2),
  ('round', 'راوند', 'راوند قطن إسفنجي. تحت الإنشاء.', 'sweatshirt', null, '{sponge}',
     '{olive,burgundy,black,babyblue,champagne}', '{M,L,XL,2XL}', false, true, 3),
  ('zip',   'هودي سوستة', 'هودي سوستة قطن إسفنجي. تحت الإنشاء.', 'zip_hoodie', null, '{sponge}',
     '{olive,burgundy,black,champagne}', '{M,L,XL,2XL}', false, true, 4)
on conflict (slug) do nothing;

-- ---------- print methods ----------
update print_methods set available = false where id in ('vinyl', 'screen', 'sub');
update print_methods set available = false, ask_price = true where id in ('emb', 'rubber', 'foam');

-- ---------- the business WhatsApp number (international form) ----------
update settings set whatsapp = '201040698906';

-- ---------- offer, shipping ----------
update offers set scope = 'all';
update shipping_regions set fee = case id when 'metro' then 80 when 'delta' then 90 else 100 end;

-- ---------- the storefront document ----------
create or replace function public_catalog() returns jsonb language sql stable security invoker
set search_path = public as $$
  select jsonb_build_object(
    'catalog', jsonb_build_object(
      'products', (select jsonb_agg(jsonb_build_object('id', slug, 'name', name, 'base', coalesce(price, 0),
                     'available', available and price is not null, 'soon', coming_soon, 'fabrics', to_jsonb(fabric_ids),
                     'colors', to_jsonb(color_ids), 'sizes', to_jsonb(size_list)) order by sort, slug)
                     from products where active and cardinality(fabric_ids) > 0 and (price is not null or coming_soon)),
      'fabrics', (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'add', add_price,
                    'available', available, 'polyester', polyester) order by sort, id)
                    from fabrics where id in (select unnest(fabric_ids) from products where active)),
      'colors', (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'hex', hex,
                   'light', light) order by sort, id) from colors where active),
      'methods', (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'price', price,
                    'available', available, 'ask', ask_price, 'desc', description) order by sort, id)
                    from print_methods where active and price is not null),
      'printSizes', (select jsonb_agg(jsonb_build_object('id', upper(id), 'mult', mult, 'box', box)
                       order by sort, id) from print_sizes where mult is not null and box is not null),
      'tiers', (select jsonb_agg(jsonb_build_object('min', min_qty, 'pct', pct, 'label', label)
                  order by min_qty) from qty_tiers),
      'zones', (select jsonb_object_agg(id, fee) from shipping_regions),
      'zoneNames', (select jsonb_object_agg(id, name) from shipping_regions),
      'screenMinQty', (select screen_min_qty from settings),
      'bulkQty', (select bulk_qty from settings),
      'depositTrips', (select deposit_trips from settings)
    ),
    'offers', (select jsonb_build_object('active', active, 'pct', pct, 'scope', scope) from offers),
    'whatsapp', (select whatsapp from settings)
  )
$$;

-- ---------- one checked and priced line: colours and sizes belong to the product ----------
create or replace function order_line(it jsonb, p_admin boolean) returns jsonb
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
  select * into c from colors where id = it ->> 'color' and active and id = any (p.color_ids);
  if not found or coalesce(it ->> 'size', '') <> all (p.size_list) then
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

-- ---------- the order: the deposit is the round-trip shipping fee ----------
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
    select v_ship * deposit_trips into v_deposit from settings;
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
