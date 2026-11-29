-- Signed-in customers see their own orders. Guests keep ordering as before.
-- The owner of an order comes from the signed-in token, never from the order data:
-- place_order() does not name this column, so the default fills it.

alter table orders add column user_id uuid references auth.users on delete set null;
-- orders the admin records for someone else belong to no account
alter table orders alter column user_id set default (case when public.is_admin() then null else auth.uid() end);
create index on orders (user_id, created_at desc);

create policy customer_read_orders on orders for select to authenticated
  using (user_id = (select auth.uid()));
create policy customer_read_items on order_items for select to authenticated
  using (exists (select 1 from orders o where o.id = order_id and o.user_id = (select auth.uid())));
