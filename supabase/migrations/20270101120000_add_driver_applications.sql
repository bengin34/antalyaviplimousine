-- Şoför başvuruları: /tr/soforumuz-ol/ formundan gelir, admin'de görünür.
--
-- Satırı ve dosyaları yalnızca submit-driver-application Edge Function yazar
-- (service role). Anon'un ne tabloda ne dosya alanında hakkı vardır: ruhsatta
-- ad, adres ve T.C. kimlik no bulunur.

create table public.driver_applications (
  id uuid primary key,
  created_at timestamptz not null default now(),
  status text not null default 'new' check (status in ('new', 'approved')),
  full_name text not null,
  phone text not null,
  greeter_phone text,
  vehicle_model text not null,
  vehicle_year smallint not null,
  plate text not null,
  english_level text not null check (english_level in ('none', 'basic', 'good')),
  has_child_seat boolean not null,
  -- { rota slug'ı: euro }, havalimanından tek yön, araç başı
  route_prices jsonb not null check (jsonb_typeof(route_prices) = 'object'),
  note text,
  vehicle_photos text[] not null check (cardinality(vehicle_photos) = 3),
  registration_photo text not null,
  extra_documents text[] not null default '{}'
);

alter table public.driver_applications enable row level security;

revoke all on table public.driver_applications from public, anon, authenticated;
grant select, delete on table public.driver_applications to authenticated;
grant update (status) on table public.driver_applications to authenticated;
grant all on table public.driver_applications to service_role;

create policy admin_read_driver_applications on public.driver_applications
  for select to authenticated using ((select public.is_admin()));
create policy admin_update_driver_applications on public.driver_applications
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy admin_delete_driver_applications on public.driver_applications
  for delete to authenticated using ((select public.is_admin()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('driver-applications', 'driver-applications', false, 3145728, array['image/jpeg']);

create policy admin_read_driver_application_files on storage.objects
  for select to authenticated
  using (bucket_id = 'driver-applications' and (select public.is_admin()));
create policy admin_delete_driver_application_files on storage.objects
  for delete to authenticated
  using (bucket_id = 'driver-applications' and (select public.is_admin()));
