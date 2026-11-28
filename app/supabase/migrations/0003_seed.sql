-- Starting catalog. Prices stay empty and stock stays 0 until the owner enters real values.
insert into settings (whatsapp, deposit_percent, banner) values
  ('201017897896', 50, 'مجموعة الكريسماس: اطلب تصميمك دلوقتي لـ 25 ديسمبر و7 يناير');

insert into shipping_zones (governorate, sort)
select g, n from unnest(array[
  'القاهرة','الجيزة','القليوبية','الإسكندرية','البحيرة','الدقهلية','الشرقية','الغربية','المنوفية',
  'كفر الشيخ','دمياط','بورسعيد','الإسماعيلية','السويس','الفيوم','بني سويف','المنيا','أسيوط','سوهاج',
  'قنا','الأقصر','أسوان','البحر الأحمر','الوادي الجديد','مطروح','شمال سيناء','جنوب سيناء'
]) with ordinality as t(g, n);

insert into print_sizes (id, name, width_cm, sort) values
  ('a6', 'صغير (A6)', 10, 1), ('a5', 'وسط (A5)', 15, 2), ('a4', 'كبير (A4)', 21, 3), ('a3', 'كبير جدًا (A3)', 30, 4);

insert into print_methods (id, name, note, categories, sort) values
  ('dtf',        'DTF ملوّن',   'ألوان كاملة وتفاصيل دقيقة', '{hoodie,zip_hoodie,tshirt,sweatshirt,tote,accessory}', 1),
  ('vinyl',      'فينيل حراري', 'أسماء وأرقام بلون واحد',     '{hoodie,zip_hoodie,tshirt,sweatshirt,tote}', 2),
  ('silkscreen', 'سلك سكرين',   'مناسب للكميات',             '{hoodie,zip_hoodie,tshirt,sweatshirt,tote}', 3),
  ('rubber',     'رابر',        'ملمس مطاطي',                '{hoodie,zip_hoodie,tshirt,sweatshirt}', 4),
  ('foam',       'فوم بارز',    'طبعة بارزة',                '{hoodie,zip_hoodie,tshirt,sweatshirt}', 5),
  ('embroidery', 'تطريز',       'خيط حقيقي',                 '{hoodie,zip_hoodie,sweatshirt,tote,accessory}', 6),
  ('uvdtf',      'UV DTF',      'للأسطح الصلبة',             '{accessory}', 7);

insert into print_prices (method_id, size_id) select m.id, s.id from print_methods m cross join print_sizes s;

insert into products (slug, name, description, category, images, featured, sort) values
  ('hoodie', 'هودي زيّك الشتوي', 'هودي شتوي بجيب كنغر. البسه سادة أو حط عليه تصميمك.', 'hoodie',
   '{/images/hoodie-blue.webp,/images/hoodie-grey.webp,/images/showroom.webp}', true, 1),
  ('zip-hoodie', 'زيب هودي', 'هودي بسوستة معدن كاملة.', 'zip_hoodie', '{/images/zip-grey.webp}', true, 2),
  ('tshirt', 'تيشرت شتوي رقبة دائرية', 'تيشرت بيزك رقبة دائرية، أساس مناسب لأي طباعة.', 'tshirt', '{}', true, 3),
  ('tote', 'توت باج', 'شنطة قماش بتصميمك أو بتصميم من عندنا.', 'tote',
   '{/images/tote-poppy.webp,/images/tote-rose.webp,/images/tote-tulip.webp}', true, 4),
  ('pencil-case', 'مقلمة', 'مقلمة باسمك أو بالرسمة اللي تحبها.', 'accessory', '{}', false, 5);

insert into variants (product_id, color_name, color_hex, size, image)
select p.id, c.name, c.hex, s.size, c.image
from products p
cross join (values
  ('لبني', '#a9cdf2', '/images/hoodie-blue.webp'), ('بني غامق', '#2e211c', '/images/hoodie-brown.webp'),
  ('بترولي', '#14686b', '/images/hoodie-teal.webp'), ('رصاصي غامق', '#4a4d55', '/images/hoodie-charcoal.webp'),
  ('نبيتي', '#5c0f24', '/images/hoodie-maroon.webp'), ('أحمر', '#c8102e', '/images/hoodie-red.webp'),
  ('رمادي فاتح', '#c4c6c8', '/images/hoodie-grey.webp'), ('كحلي', '#1f232e', '/images/hoodie-navy.webp'),
  ('جملي', '#b5773c', null), ('أسود', '#141414', null), ('أوف وايت', '#efeadf', null), ('بنفسجي', '#4b2170', null)
) as c(name, hex, image)
cross join unnest(array['S','M','L','XL','XXL']) as s(size)
where p.slug = 'hoodie';

insert into variants (product_id, color_name, color_hex, size, image)
select p.id, c.name, c.hex, s.size, c.image
from products p
cross join (values ('رمادي فاتح', '#c4c6c8', '/images/zip-grey.webp'), ('بني', '#4a2c22', null)) as c(name, hex, image)
cross join unnest(array['S','M','L','XL','XXL']) as s(size)
where p.slug = 'zip-hoodie';

insert into variants (product_id, color_name, color_hex, size)
select p.id, c.name, c.hex, s.size
from products p
cross join (values ('أسود', '#141414'), ('أبيض', '#f7f7f5')) as c(name, hex)
cross join unnest(array['S','M','L','XL','XXL']) as s(size)
where p.slug = 'tshirt';

insert into variants (product_id, color_name, color_hex, size)
select id, 'طبيعي', '#e8dfc9', 'مقاس واحد' from products where slug in ('tote', 'pencil-case');
