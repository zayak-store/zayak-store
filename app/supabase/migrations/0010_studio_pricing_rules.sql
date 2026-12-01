-- Studio (v1) pure pricing, bounding-box A-tier containment, layer-kind method
-- rules, and deposit calculation in SQL, matching js/studio/geom.js,
-- js/studio/pricing.js, and js/studio/rules.js.

-- ---------- visible layers across canonical zones ----------
create function studio_visible_layers(p_scene jsonb)
returns setof jsonb
language sql immutable set search_path = public as $$
  select l
  from unnest(array['front', 'back', 'sleeve_r', 'sleeve_l', 'hood', 'pocket']) as z(zone_id)
  cross join lateral jsonb_array_elements(
    case
      when jsonb_typeof(p_scene -> 'zones' -> z.zone_id -> 'layers') = 'array'
      then p_scene -> 'zones' -> z.zone_id -> 'layers'
      else '[]'::jsonb
    end
  ) as l
  where not coalesce((l ->> 'hidden')::boolean, false)
$$;

-- ---------- rotated bounding box of visible layers in one zone ----------
create function studio_bbox(p_layers jsonb)
returns table(w float8, h float8, visible_count int)
language plpgsql immutable set search_path = public as $$
declare
  l jsonb;
  v_min_x float8 := 'Infinity'::float8;
  v_min_y float8 := 'Infinity'::float8;
  v_max_x float8 := '-Infinity'::float8;
  v_max_y float8 := '-Infinity'::float8;
  v_cx float8; v_cy float8; v_lw float8; v_lh float8;
  v_rad float8; v_c float8; v_s float8; v_bw float8; v_bh float8;
  v_count int := 0;
begin
  if jsonb_typeof(p_layers) <> 'array' then
    return query select 0::float8, 0::float8, 0;
    return;
  end if;

  for l in select * from jsonb_array_elements(p_layers) loop
    if coalesce((l ->> 'hidden')::boolean, false) then
      continue;
    end if;
    v_count := v_count + 1;
    v_cx := coalesce((l ->> 'x')::float8, 0);
    v_cy := coalesce((l ->> 'y')::float8, 0);
    v_lw := abs(coalesce((l ->> 'w')::float8, 0));
    v_lh := abs(coalesce((l ->> 'h')::float8, 0));
    v_rad := radians(coalesce((l ->> 'rot')::float8, 0));
    v_c := abs(cos(v_rad));
    v_s := abs(sin(v_rad));
    v_bw := v_lw * v_c + v_lh * v_s;
    v_bh := v_lw * v_s + v_lh * v_c;

    v_min_x := least(v_min_x, v_cx - v_bw / 2.0);
    v_max_x := greatest(v_max_x, v_cx + v_bw / 2.0);
    v_min_y := least(v_min_y, v_cy - v_bh / 2.0);
    v_max_y := greatest(v_max_y, v_cy + v_bh / 2.0);
  end loop;

  if v_count = 0 then
    return query select 0::float8, 0::float8, 0;
  else
    return query select (v_max_x - v_min_x), (v_max_y - v_min_y), v_count;
  end if;
end $$;

-- ---------- A-tier containment in either orientation ----------
create function studio_tier_for_box(p_w float8, p_h float8)
returns text
language plpgsql immutable set search_path = public as $$
declare
  v_short float8 := least(p_w, p_h);
  v_long float8 := greatest(p_w, p_h);
  v_eps constant float8 := 1e-6;
begin
  if v_short <= 10.5 + v_eps and v_long <= 14.8 + v_eps then return 'a6'; end if;
  if v_short <= 14.8 + v_eps and v_long <= 21.0 + v_eps then return 'a5'; end if;
  if v_short <= 21.0 + v_eps and v_long <= 29.7 + v_eps then return 'a4'; end if;
  return 'a3';
end $$;

create function studio_zone_tier(p_zone text, p_w float8, p_h float8)
returns text
language sql immutable set search_path = public as $$
  select case
    when p_zone in ('sleeve_r', 'sleeve_l', 'hood', 'pocket') then 'a6'
    else studio_tier_for_box(p_w, p_h)
  end
$$;

-- ---------- studio line pricing ----------
create function studio_line_price(p_scene jsonb, p_product text, p_fabric text, p_method text, p_qty int,
                                  out unit int, out total int, out prints jsonb)
language plpgsql stable set search_path = public as $$
declare
  v_base int; v_add int; v_method int; v_offer int; v_tier int;
  v_zone text; v_bbox record; v_tier_id text; v_mult float8; v_z_price int;
  v_print_total int := 0;
  v_before int; v_gross int;
  v_qty int := greatest(1, coalesce(p_qty, 1));
  v_lines jsonb := '[]'::jsonb;
begin
  select price into v_base from products where slug = p_product;
  select add_price into v_add from fabrics where id = p_fabric;
  select price into v_method from print_methods where id = p_method;

  foreach v_zone in array array['front', 'back', 'sleeve_r', 'sleeve_l', 'hood', 'pocket'] loop
    select * into v_bbox from studio_bbox(p_scene -> 'zones' -> v_zone -> 'layers');
    if v_bbox.visible_count > 0 then
      v_tier_id := studio_zone_tier(v_zone, v_bbox.w, v_bbox.h);
      select mult::float8 into v_mult from print_sizes where id = v_tier_id;
      v_z_price := floor(v_method::float8 * coalesce(v_mult, 1.0::float8) + 0.5)::int;
      v_print_total := v_print_total + v_z_price;
      v_lines := v_lines || jsonb_build_object(
        'zoneId', v_zone, 'printSize', upper(v_tier_id), 'price', v_z_price);
    end if;
  end loop;

  select pct into v_offer from offers where active and (scope = 'all' or scope = p_product);
  v_before := v_base + v_add + v_print_total;
  unit := v_before - floor((v_before * coalesce(v_offer, 0)) / 100.0::float8 + 0.5)::int;
  v_gross := unit * v_qty;
  select pct into v_tier from qty_tiers where min_qty <= v_qty order by min_qty desc limit 1;
  total := v_gross - floor((v_gross * coalesce(v_tier, 0)) / 100.0::float8 + 0.5)::int;
  prints := v_lines;
end $$;

-- ---------- spot colour count (returns -1 if any visible raster image exists) ----------
create function studio_spot_color_count(p_scene jsonb)
returns int
language plpgsql immutable set search_path = public as $$
declare
  l jsonb;
  st jsonb;
  v_kind text;
  v_colors text[] := '{}';
  v_c text;
  v_p text;
  v_a text;
begin
  for l in select * from studio_visible_layers(p_scene) loop
    v_kind := l ->> 'kind';
    if v_kind = 'image' then
      return -1;
    elsif v_kind = 'text' then
      v_c := lower(coalesce(l ->> 'color', 'auto'));
      if not (v_c = any(v_colors)) then v_colors := v_colors || v_c; end if;
    elsif v_kind = 'shape' then
      v_c := lower(coalesce(l ->> 'fill', 'none'));
      if v_c <> 'none' and not (v_c = any(v_colors)) then v_colors := v_colors || v_c; end if;
      v_c := lower(coalesce(l ->> 'stroke', 'none'));
      if v_c <> 'none' and not (v_c = any(v_colors)) then v_colors := v_colors || v_c; end if;
    elsif v_kind = 'library' then
      v_p := lower(coalesce(l -> 'colors' ->> 'p', 'auto'));
      v_a := lower(coalesce(l -> 'colors' ->> 'a', 'auto'));
      v_p := case when v_p = 'auto' then 'auto_p' else v_p end;
      v_a := case when v_a = 'auto' then 'auto_a' else v_a end;
      if not (v_p = any(v_colors)) then v_colors := v_colors || v_p; end if;
      if not (v_a = any(v_colors)) then v_colors := v_colors || v_a; end if;
    elsif v_kind = 'brush' then
      if jsonb_typeof(l -> 'strokes') = 'array' then
        for st in select * from jsonb_array_elements(l -> 'strokes') loop
          if not coalesce((st ->> 'erase')::boolean, false) and coalesce(st ->> 'color', '') <> '' then
            v_c := lower(st ->> 'color');
            if not (v_c = any(v_colors)) then v_colors := v_colors || v_c; end if;
          end if;
        end loop;
      end if;
    end if;
  end loop;
  return coalesce(array_length(v_colors, 1), 0);
end $$;

-- ---------- layer-kind method & deposit rules ----------
create function studio_method_block_reason(p_scene jsonb, p_fabric text, p_color text, p_method text, p_qty int)
returns text
language plpgsql stable set search_path = public as $$
declare
  m print_methods;
  f fabrics;
  c colors;
  v_screen_min int;
  v_spots int;
  v_qty int := greatest(1, coalesce(p_qty, 1));
  v_allowed text[];
begin
  select * into m from print_methods where id = p_method and active and price is not null;
  if not found or not m.available then
    return 'مش متاحة دلوقتي.';
  end if;

  if m.id = 'sub' then
    select * into f from fabrics where id = p_fabric;
    if not found or not f.polyester then
      return 'السبليميشن محتاج خامة بوليستر.';
    end if;
    select * into c from colors where id = p_color;
    if not found or not c.light then
      return 'السبليميشن بيطلع على الألوان الفاتحة بس.';
    end if;
  end if;

  if m.id = 'screen' then
    select screen_min_qty into v_screen_min from settings;
    if v_qty < v_screen_min then
      return 'السكرين للكميات من ' || v_screen_min || ' قطعة.';
    end if;
    v_spots := studio_spot_color_count(p_scene);
    if v_spots = -1 then
      return 'السكرين محتاج تصميم بألوان محددة، مش صورة.';
    end if;
    if v_spots > 4 then
      return 'السكرين لحد 4 ألوان بالكتير.';
    end if;
  end if;

  if m.id in ('emb', 'vinyl', 'foam', 'rubber') then
    v_allowed := array['text', 'library', 'shape'];
    if exists (select 1 from studio_visible_layers(p_scene) l where not ((l ->> 'kind') = any(v_allowed))) then
      return case when m.id = 'emb'
        then 'التطريز للّوجو والأشكال والنص بس.'
        else 'التقنية دي للأشكال والنصوص والملصقات بألوان سادة بس.'
      end;
    end if;
  end if;

  if m.id = 'emb' then
    if exists (select 1 from studio_visible_layers(p_scene) l
                where l ->> 'kind' = 'text' and coalesce((l ->> 'h')::float8, 0) < 0.7) then
      return 'أقل ارتفاع للنص في التطريز 0.7 سم.';
    end if;
  end if;

  return '';
end $$;

create function studio_needs_deposit(p_scene jsonb)
returns boolean
language sql immutable set search_path = public as $$
  select exists (
    select 1 from studio_visible_layers(p_scene) l
    where l ->> 'kind' <> 'library'
  )
$$;

-- Keep internal until Package 10 exposes save_design() / studio place_order().
revoke all on function studio_visible_layers(jsonb) from public, anon, authenticated;
revoke all on function studio_bbox(jsonb) from public, anon, authenticated;
revoke all on function studio_tier_for_box(float8, float8) from public, anon, authenticated;
revoke all on function studio_zone_tier(text, float8, float8) from public, anon, authenticated;
revoke all on function studio_line_price(jsonb, text, text, text, int) from public, anon, authenticated;
revoke all on function studio_spot_color_count(jsonb) from public, anon, authenticated;
revoke all on function studio_method_block_reason(jsonb, text, text, text, int) from public, anon, authenticated;
revoke all on function studio_needs_deposit(jsonb) from public, anon, authenticated;
