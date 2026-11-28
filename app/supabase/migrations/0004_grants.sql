-- New Supabase projects grant nothing automatically. These are the table privileges;
-- row level security (0001) still decides which rows each person may touch.
grant usage on schema public to anon, authenticated;

grant select on products, variants, print_methods, print_sizes, print_prices, shipping_zones, settings
  to anon, authenticated;

-- signed-in users: only the admin passes the row level security checks
grant insert, update, delete on products, variants, print_methods, print_sizes, print_prices,
  shipping_zones, settings, coupons to authenticated;
grant select on coupons, orders, order_items, order_events to authenticated;
grant update on orders to authenticated;

-- policies call this function as the visiting role
grant execute on function is_admin() to anon, authenticated;
