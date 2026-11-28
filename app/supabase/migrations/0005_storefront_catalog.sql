-- Make the database match the storefront's data model (fabrics, colours, quantity tiers,
-- one general offer, shipping regions) and expose it as one read-only document.
-- Additive. checkout() still prices the old way; it is rewritten with orders (phase 3).

create table fabrics (
  id text primary key check (id ~ '^[a-z0-9]+$'),
  name text not null,
  add_price int not null default 0 check (add_price >= 0),
  polyester boolean not null default false,
  available boolean not null default true,
  sort int not null default 0
);

create table colors (
  id text primary key check (id ~ '^[a-z0-9]+$'),
  name text not null,
  hex text not null check (hex ~ '^#[0-9a-fA-F]{6}$'),
  light boolean not null default false,
  sort int not null default 0
);

create table qty_tiers (
  min_qty int primary key check (min_qty >= 1),
  pct int not null check (pct between 0 and 90),
  label text not null
);

create table offers (
  id boolean primary key default true check (id),   -- single row
  active boolean not null default false,
  pct int not null default 10 check (pct between 1 and 90),
  scope text not null default 'all'                  -- 'all' or a product slug
);

create table shipping_regions (
  id text primary key check (id ~ '^[a-z]+$'),
  name text not null,
  fee int not null check (fee >= 0),
  sort int not null default 0
);

alter table products
  add column fabric_ids text[] not null default '{}',  -- empty = not offered in the designer
  add column available boolean not null default true;  -- false = shown as unavailable

alter table print_methods
  add column price int check (price >= 0),             -- price at A4; null = not in the designer
  add column description text not null default '',
  add column available boolean not null default true,
  add constraint print_methods_id_format check (id ~ '^[a-z0-9]+$');

alter table print_sizes
  add column mult numeric check (mult > 0),
  add column box numeric check (box > 0 and box <= 1),
  add constraint print_sizes_id_format check (id ~ '^[a-z0-9]+$');

alter table settings
  add column screen_min_qty int not null default 20 check (screen_min_qty >= 1),
  add column bulk_qty int not null default 20 check (bulk_qty >= 1);

-- ---------- starting values: the prices the storefront already shows ----------
insert into fabrics (id, name, add_price, polyester, sort) values
  ('light',  'قطن 100% خفيف',   0,   false, 1),
  ('heavy',  'قطن تقيل',        60,  false, 2),
  ('poly',   'بوليستر رياضي',   20,  true,  3),
  ('melton', 'ميلتون',          0,   false, 4),
  ('fur',    'ميلتون مبطن فرو', 120, false, 5);

insert into colors (id, name, hex, light, sort) values
  ('black',    'أسود',    '#17171A', false, 1),
  ('white',    'أبيض',    '#F6F6F3', true,  2),
  ('offwhite', 'أوف وايت', '#ECE6D6', true,  3),
  ('grey',     'رمادي',   '#A3A3A8', true,  4),
  ('navy',     'كحلي',    '#1E2B47', false, 5),
  ('olive',    'زيتي',    '#4C5231', false, 6),
  ('beige',    'بيج',     '#D9C8A7', true,  7);

insert into qty_tiers (min_qty, pct, label) values
  (1, 0, '1–4'), (5, 7, '5–19'), (20, 15, '20–49'), (50, 22, '+50');

insert into offers (active, pct, scope) values (true, 10, 'hoodie');

insert into shipping_regions (id, name, fee, sort) values
  ('metro', 'القاهرة الكبرى', 50, 1), ('delta', 'الدلتا والقناة', 65, 2),
  ('upper', 'الصعيد', 85, 3), ('frontier', 'المحافظات الحدودية', 110, 4);

insert into products (slug, name, category, price, fabric_ids, sort) values
  ('tee',      'تيشرت عادي',      'tshirt',     250, '{light,heavy,poly}', 1),
  ('oversize', 'تيشرت أوفرسايز', 'tshirt',     320, '{light,heavy,poly}', 2),
  ('hoodie',   'هودي',           'hoodie',     650, '{melton,fur}',       3),
  ('sweat',    'سويت شيرت',      'sweatshirt', 520, '{melton,fur}',       4)
on conflict (slug) do update
  set name = excluded.name, price = excluded.price,
      fabric_ids = excluded.fabric_ids, sort = excluded.sort;

insert into print_methods (id, name, description, price, categories, sort) values
  ('dtf',    'DTF',      'طبعة ملونة بالتفاصيل، تنفع لأي صورة وأي لون قماش.',        90,  '{hoodie,zip_hoodie,tshirt,sweatshirt,tote,accessory}', 1),
  ('rubber', 'رابر',     'طبعة مطاطية ناعمة، حلوة للوجوهات والكلام.',                70,  '{hoodie,zip_hoodie,tshirt,sweatshirt}', 2),
  ('vinyl',  'فينيل',    'ألوان سادة مقصوصة، حادة ولامعة. للنص والأشكال البسيطة.',   80,  '{hoodie,zip_hoodie,tshirt,sweatshirt,tote}', 3),
  ('foam',   'فوم',      'طبعة بارزة بتحسها بإيدك، شكلها ثلاثي الأبعاد.',            120, '{hoodie,zip_hoodie,tshirt,sweatshirt}', 4),
  ('sub',    'سبليميشن', 'الحبر بيدخل جوه القماش فمش بيتقشر. للبوليستر الفاتح بس.', 60,  '{tshirt}', 5),
  ('screen', 'سكرين',    'أرخص طريقة للكميات الكبيرة، ألوان قوية وتعيش.',            45,  '{hoodie,zip_hoodie,tshirt,sweatshirt,tote}', 6),
  ('emb',    'تطريز',    'خيط متطرز على القماش، شكل فخم للّوجو والنص.',              150, '{hoodie,zip_hoodie,tshirt,sweatshirt,tote,accessory}', 7)
on conflict (id) do update
  set name = excluded.name, description = excluded.description, price = excluded.price,
      categories = excluded.categories, sort = excluded.sort;

-- replaced by 'screen' and 'emb'
update print_methods set active = false where id in ('silkscreen', 'embroidery');

update print_sizes s set mult = v.mult, box = v.box
  from (values ('a6', 0.5, 0.45), ('a5', 0.7, 0.62), ('a4', 1, 0.82), ('a3', 1.5, 1)) as v(id, mult, box)
 where s.id = v.id;

-- ---------- access ----------
alter table fabrics enable row level security;
alter table colors enable row level security;
alter table qty_tiers enable row level security;
alter table offers enable row level security;
alter table shipping_regions enable row level security;

create policy read_fabrics on fabrics for select using (true);
create policy read_colors on colors for select using (true);
create policy read_tiers on qty_tiers for select using (true);
create policy read_offers on offers for select using (true);
create policy read_regions on shipping_regions for select using (true);

create policy admin_fabrics on fabrics for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_colors on colors for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_tiers on qty_tiers for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_offers on offers for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_regions on shipping_regions for all to authenticated using (is_admin()) with check (is_admin());

grant select on fabrics, colors, qty_tiers, offers, shipping_regions to anon, authenticated;
grant insert, update, delete on fabrics, colors, qty_tiers, offers, shipping_regions to authenticated;

-- ---------- the storefront document ----------
-- security invoker: row level security applies to whoever calls it.
create function public_catalog() returns jsonb language sql stable security invoker
set search_path = public as $$
  select jsonb_build_object(
    'catalog', jsonb_build_object(
      'products', (select jsonb_agg(jsonb_build_object('id', slug, 'name', name, 'base', price,
                     'available', available, 'fabrics', to_jsonb(fabric_ids)) order by sort, slug)
                     from products where active and price is not null and cardinality(fabric_ids) > 0),
      'fabrics', (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'add', add_price,
                    'available', available, 'polyester', polyester) order by sort, id) from fabrics),
      'colors', (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'hex', hex,
                   'light', light) order by sort, id) from colors),
      'methods', (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'price', price,
                    'available', available, 'desc', description) order by sort, id)
                    from print_methods where active and price is not null),
      'printSizes', (select jsonb_agg(jsonb_build_object('id', upper(id), 'mult', mult, 'box', box)
                       order by sort, id) from print_sizes where mult is not null and box is not null),
      'tiers', (select jsonb_agg(jsonb_build_object('min', min_qty, 'pct', pct, 'label', label)
                  order by min_qty) from qty_tiers),
      'zones', (select jsonb_object_agg(id, fee) from shipping_regions),
      'zoneNames', (select jsonb_object_agg(id, name) from shipping_regions),
      'screenMinQty', (select screen_min_qty from settings),
      'bulkQty', (select bulk_qty from settings)
    ),
    'offers', (select jsonb_build_object('active', active, 'pct', pct, 'scope', scope) from offers),
    'whatsapp', (select whatsapp from settings)
  )
$$;

revoke all on function public_catalog() from public;
grant execute on function public_catalog() to anon, authenticated;
