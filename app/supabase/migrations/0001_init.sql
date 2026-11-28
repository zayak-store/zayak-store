-- ZAYAK store, base schema. Money is whole Egyptian pounds.

create type order_status as enum
  ('new','confirmed','deposit_paid','in_production','ready','shipped','delivered','cancelled','returned');

create table products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name text not null,
  description text not null default '',
  category text not null check (category in ('hoodie','zip_hoodie','tshirt','sweatshirt','tote','accessory')),
  is_ready boolean not null default true,
  is_customizable boolean not null default true,
  price int check (price > 0),                 -- null = price not announced yet
  compare_at_price int check (compare_at_price > 0),
  images text[] not null default '{}',
  active boolean not null default true,
  featured boolean not null default false,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products on delete cascade,
  color_name text not null,
  color_hex text not null check (color_hex ~ '^#[0-9a-fA-F]{6}$'),
  size text not null,
  stock int not null default 0 check (stock >= 0),
  price_delta int not null default 0,
  image text,
  active boolean not null default true,
  unique (product_id, color_name, size)
);
create index on variants (product_id);

create table print_methods (
  id text primary key,
  name text not null,
  note text not null default '',
  categories text[] not null,                  -- product categories it can be applied to
  active boolean not null default true,
  sort int not null default 0
);

create table print_sizes (
  id text primary key,
  name text not null,
  width_cm int not null,
  sort int not null default 0
);

create table print_prices (
  method_id text not null references print_methods on delete cascade,
  size_id text not null references print_sizes on delete cascade,
  price int check (price >= 0),                -- null = quoted on WhatsApp
  primary key (method_id, size_id)
);

create table shipping_zones (
  governorate text primary key,
  fee int check (fee >= 0),                    -- null = confirmed on WhatsApp
  active boolean not null default true,
  sort int not null default 0
);

create table coupons (
  code text primary key check (code = upper(code)),
  kind text not null check (kind in ('percent','fixed')),
  value int not null check (value > 0),
  min_subtotal int not null default 0,
  max_uses int,
  used int not null default 0,
  expires_at timestamptz,
  active boolean not null default true,
  check (kind <> 'percent' or value <= 90)
);

create table settings (
  id boolean primary key default true check (id),   -- single row
  whatsapp text not null default '',
  deposit_percent int not null default 50 check (deposit_percent between 0 and 100),
  banner text not null default '',
  instagram text not null default '',
  facebook text not null default '',
  tiktok text not null default ''
);

create table orders (
  id uuid primary key default gen_random_uuid(),
  order_no int generated always as identity (start with 1001) unique,
  customer_name text not null,
  phone text not null,
  governorate text not null,
  address text not null,
  notes text not null default '',
  status order_status not null default 'new',
  source text not null default 'web' check (source in ('web','manual')),
  subtotal int not null,
  discount int not null default 0,
  shipping int,                                 -- null = to be confirmed
  total int not null,
  deposit_due int not null default 0,
  price_pending boolean not null default false, -- some print or shipping price still unknown
  coupon_code text,
  stock_released boolean not null default false,
  created_at timestamptz not null default now()
);
create index on orders (created_at desc);
create index on orders (phone, created_at);

create table order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders on delete cascade,
  variant_id uuid references variants on delete set null,
  product_name text not null,
  color_name text not null,
  size text not null,
  qty int not null check (qty between 1 and 500),
  unit_price int not null,
  prints jsonb not null default '[]',
  line_total int not null
);
create index on order_items (order_id);

create table order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references orders on delete cascade,
  status order_status not null,
  note text not null default '',
  at timestamptz not null default now()
);
create index on order_events (order_id);

-- ---------- roles ----------
-- app_metadata can only be written by the server, never by the signed-in user.
create function is_admin() returns boolean language sql stable
set search_path = '' as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
$$;

-- ---------- pricing and ordering (single source of truth) ----------
-- payload: {items:[{variant_id,qty,prints:[{location,method_id,size_id,x,y,text,font,color,file}]}],
--           governorate, coupon, customer_name, phone, address, notes}
-- p_commit = false returns a quote and writes nothing.
create function checkout(payload jsonb, p_commit boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  it jsonb; pr jsonb; v record; pp record;
  v_qty int; v_unit int; v_prints jsonb;
  v_lines jsonb := '[]'; v_subtotal int := 0; v_discount int := 0; v_ship int;
  v_pending boolean := false; v_coupon coupons%rowtype; v_coupon_error text;
  v_code text := upper(trim(coalesce(payload->>'coupon','')));
  v_gov text := trim(coalesce(payload->>'governorate',''));
  v_phone text := regexp_replace(coalesce(payload->>'phone',''), '\D', '', 'g');
  v_name text := trim(coalesce(payload->>'customer_name',''));
  v_addr text := trim(coalesce(payload->>'address',''));
  v_total int; v_deposit int; v_order orders%rowtype; v_custom_total int := 0;
begin
  if coalesce(jsonb_typeof(payload->'items'),'') <> 'array' then raise exception 'bad_items'; end if;
  if jsonb_array_length(payload->'items') not between 1 and 30 then raise exception 'bad_items'; end if;

  -- lock variant rows in a stable order so two checkouts cannot deadlock
  if p_commit then
    perform 1 from variants
     where id in (select (x->>'variant_id')::uuid from jsonb_array_elements(payload->'items') x)
     order by id for update;
  end if;

  for it in select * from jsonb_array_elements(payload->'items') loop
    v_qty := (it->>'qty')::int;
    if v_qty is null or v_qty not between 1 and 500 then raise exception 'bad_qty'; end if;

    select va.id, va.color_name, va.size, va.stock, va.price_delta,
           p.name, p.price, p.category, p.is_customizable
      into v
      from variants va join products p on p.id = va.product_id
     where va.id = (it->>'variant_id')::uuid and va.active and p.active;
    if not found then raise exception 'unavailable'; end if;
    if v.price is null then raise exception 'no_price:%', v.name; end if;

    v_unit := v.price + v.price_delta;
    v_prints := coalesce(it->'prints', '[]');
    if jsonb_typeof(v_prints) <> 'array' then raise exception 'bad_prints'; end if;
    if jsonb_array_length(v_prints) > 6 or length(v_prints::text) > 6000 then
      raise exception 'bad_prints';
    end if;
    if jsonb_array_length(v_prints) > 0 and not v.is_customizable then
      raise exception 'not_customizable';
    end if;

    for pr in select * from jsonb_array_elements(v_prints) loop
      select pp2.price into pp
        from print_prices pp2 join print_methods m on m.id = pp2.method_id
       where pp2.method_id = pr->>'method_id' and pp2.size_id = pr->>'size_id'
         and m.active and v.category = any (m.categories);
      if not found then raise exception 'bad_print'; end if;
      if pp.price is null then v_pending := true; else v_unit := v_unit + pp.price; end if;
    end loop;

    if p_commit then
      update variants set stock = stock - v_qty where id = v.id and stock >= v_qty;
      if not found then
        raise exception 'out_of_stock:%', v.name || ' ' || v.color_name || ' ' || v.size;
      end if;
    elsif (select sum((x->>'qty')::int) from jsonb_array_elements(payload->'items') x
            where x->>'variant_id' = it->>'variant_id') > v.stock then
      raise exception 'out_of_stock:%', v.name || ' ' || v.color_name || ' ' || v.size;
    end if;

    v_subtotal := v_subtotal + v_unit * v_qty;
    if jsonb_array_length(v_prints) > 0 then v_custom_total := v_custom_total + v_unit * v_qty; end if;
    v_lines := v_lines || jsonb_build_object(
      'variant_id', v.id, 'product_name', v.name, 'color_name', v.color_name, 'size', v.size,
      'qty', v_qty, 'unit_price', v_unit, 'prints', v_prints, 'line_total', v_unit * v_qty);
  end loop;

  if v_code <> '' then
    if p_commit then
      select * into v_coupon from coupons where code = v_code for update;
    else
      select * into v_coupon from coupons where code = v_code;
    end if;
    if v_coupon.code is null or not v_coupon.active
       or (v_coupon.expires_at is not null and v_coupon.expires_at < now())
       or (v_coupon.max_uses is not null and v_coupon.used >= v_coupon.max_uses) then
      v_coupon_error := 'invalid';
    elsif v_subtotal < v_coupon.min_subtotal then
      v_coupon_error := 'min:' || v_coupon.min_subtotal;
    else
      v_discount := least(v_subtotal, case v_coupon.kind
        when 'percent' then v_subtotal * v_coupon.value / 100 else v_coupon.value end);
    end if;
  end if;

  if v_gov <> '' then
    select fee into v_ship from shipping_zones where governorate = v_gov and active;
    if not found then raise exception 'bad_governorate'; end if;
  end if;
  if v_ship is null then v_pending := true; end if;

  v_total := v_subtotal - v_discount + coalesce(v_ship, 0);
  -- Deposit applies to the custom-printed share of the order only.
  v_deposit := ceil((v_subtotal - v_discount)::numeric * v_custom_total / v_subtotal
                    * (select deposit_percent from settings) / 100)::int;

  if not p_commit then
    return jsonb_build_object('lines', v_lines, 'subtotal', v_subtotal, 'discount', v_discount,
      'shipping', v_ship, 'total', v_total, 'deposit_due', v_deposit,
      'price_pending', v_pending, 'coupon_error', v_coupon_error);
  end if;

  if v_coupon_error is not null then raise exception 'bad_coupon'; end if;
  if length(v_name) not between 2 and 80 then raise exception 'bad_name'; end if;
  if v_phone !~ '^01[0125][0-9]{8}$' then raise exception 'bad_phone'; end if;
  if v_gov = '' then raise exception 'bad_governorate'; end if;
  if length(v_addr) not between 5 and 300 then raise exception 'bad_address'; end if;
  if not is_admin() then
    -- basic flood protection for the public checkout
    if (select count(*) from orders where phone = v_phone and created_at > now() - interval '1 hour') >= 5
       or (select count(*) from orders where source = 'web' and created_at > now() - interval '1 hour') >= 60 then
      raise exception 'too_many';
    end if;
  end if;

  insert into orders (customer_name, phone, governorate, address, notes, source, subtotal, discount,
                      shipping, total, deposit_due, price_pending, coupon_code)
  values (v_name, v_phone, v_gov, v_addr, left(coalesce(payload->>'notes',''), 500),
          case when is_admin() then 'manual' else 'web' end,
          v_subtotal, v_discount, v_ship, v_total, v_deposit, v_pending,
          case when v_discount > 0 then v_code end)
  returning * into v_order;

  insert into order_items (order_id, variant_id, product_name, color_name, size, qty, unit_price, prints, line_total)
  select v_order.id, (l->>'variant_id')::uuid, l->>'product_name', l->>'color_name', l->>'size',
         (l->>'qty')::int, (l->>'unit_price')::int, l->'prints', (l->>'line_total')::int
    from jsonb_array_elements(v_lines) l;
  insert into order_events (order_id, status) values (v_order.id, 'new');
  if v_discount > 0 then update coupons set used = used + 1 where code = v_code; end if;

  return jsonb_build_object('order_no', v_order.order_no, 'subtotal', v_subtotal, 'discount', v_discount,
    'shipping', v_ship, 'total', v_total, 'deposit_due', v_deposit, 'price_pending', v_pending,
    'lines', v_lines);
end $$;

-- Admin status change. Cancelling or returning puts the stock back exactly once.
create function set_order_status(p_order uuid, p_status order_status, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
declare o orders%rowtype;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'not_found'; end if;
  if o.stock_released and p_status not in ('cancelled','returned') then
    raise exception 'order_closed';
  end if;
  if p_status in ('cancelled','returned') and not o.stock_released then
    update variants v set stock = v.stock + s.qty
      from (select variant_id, sum(qty)::int qty from order_items where order_id = o.id group by variant_id) s
     where v.id = s.variant_id;
    update orders set stock_released = true where id = o.id;
  end if;
  update orders set status = p_status where id = o.id;
  insert into order_events (order_id, status, note) values (o.id, p_status, left(coalesce(p_note,''), 300));
end $$;

revoke all on function checkout(jsonb, boolean) from public;
revoke all on function set_order_status(uuid, order_status, text) from public, anon;
grant execute on function checkout(jsonb, boolean) to anon, authenticated;
grant execute on function set_order_status(uuid, order_status, text) to authenticated;

-- ---------- row level security ----------
alter table products enable row level security;
alter table variants enable row level security;
alter table print_methods enable row level security;
alter table print_sizes enable row level security;
alter table print_prices enable row level security;
alter table shipping_zones enable row level security;
alter table settings enable row level security;
alter table coupons enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;
alter table order_events enable row level security;

create policy read_products on products for select using (active or is_admin());
create policy read_variants on variants for select using (active or is_admin());
create policy read_methods on print_methods for select using (true);
create policy read_sizes on print_sizes for select using (true);
create policy read_prices on print_prices for select using (true);
create policy read_zones on shipping_zones for select using (true);
create policy read_settings on settings for select using (true);

create policy admin_products on products for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_variants on variants for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_methods on print_methods for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_sizes on print_sizes for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_prices on print_prices for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_zones on shipping_zones for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_settings on settings for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_coupons on coupons for all to authenticated using (is_admin()) with check (is_admin());
-- Orders are created only through checkout() and change status only through set_order_status().
create policy admin_read_orders on orders for select to authenticated using (is_admin());
create policy admin_edit_orders on orders for update to authenticated using (is_admin()) with check (is_admin());
create policy admin_read_items on order_items for select to authenticated using (is_admin());
create policy admin_read_events on order_events for select to authenticated using (is_admin());
