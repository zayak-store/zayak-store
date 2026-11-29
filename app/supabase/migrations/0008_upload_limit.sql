-- Visitors can add design files without signing in, so the number of uploads is
-- capped: one script cannot fill the storage. The admin is not limited.

create function upload_allowed() returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) filter (where created_at > now() - interval '1 hour') < 30
     and count(*) < 100
    from storage.objects
   where bucket_id = 'designs' and created_at > now() - interval '1 day'
$$;

revoke all on function upload_allowed() from public;
grant execute on function upload_allowed() to anon, authenticated;

alter policy designs_upload on storage.objects
  with check (bucket_id = 'designs'
    and name ~ '^uploads/[0-9a-f-]{36}\.(jpg|png|webp)$'
    and (public.is_admin() or public.upload_allowed()));
