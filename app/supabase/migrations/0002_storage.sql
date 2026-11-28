-- Public product photos (admin writes) and private customer artwork (visitors can only add).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('catalog', 'catalog', true, 5242880, array['image/jpeg','image/png','image/webp']),
  ('designs', 'designs', false, 8388608, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy catalog_admin on storage.objects for all to authenticated
  using (bucket_id = 'catalog' and public.is_admin())
  with check (bucket_id = 'catalog' and public.is_admin());

create policy designs_upload on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'designs' and name ~ '^uploads/[0-9a-f-]{36}\.(jpg|png|webp)$');

create policy designs_admin_read on storage.objects for select to authenticated
  using (bucket_id = 'designs' and public.is_admin());

create policy designs_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'designs' and public.is_admin());
