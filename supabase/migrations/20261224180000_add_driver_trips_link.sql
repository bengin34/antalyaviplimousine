-- Şoförün şifresiz seyahat sayfası: /admin/#seyahatler/<token>
--
-- Linki bilen yaklaşan seyahatleri okur, başka hiçbir şey yapamaz. Token 122
-- bit rastgele uuid'dir; yenilenince eski link anında ölür. Düz metin durur,
-- çünkü yönetici linki yeniden gönderebilmeli ve o tabloyu okuyabilen tek rol
-- zaten bütün rezervasyonları okuyabiliyor.

create table public.driver_access (
  id smallint primary key default 1 check (id = 1),
  token uuid not null,
  updated_at timestamptz not null default now()
);

alter table public.driver_access enable row level security;

revoke all on table public.driver_access from public, anon, authenticated;
grant select, insert, update on table public.driver_access to authenticated;

create policy admin_all_driver_access on public.driver_access
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- Geçersiz token null, seyahat yoksa [] döner. Alanlar tek tek sayılır: e-posta,
-- maliyet, kâr ve iç notlar bilerek yok; kartlı ödemede tutar da gitmez.
create function public.driver_trips(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when exists (
    select 1 from public.driver_access a where a.token = p_token
  ) then coalesce((
    select jsonb_agg(jsonb_build_object(
      'booking_ref', b.booking_ref,
      'status', b.status,
      'trip_type', b.trip_type,
      'created_at', b.created_at,
      'customer_name', b.customer_name,
      'customer_phone', b.customer_phone,
      'hotel_name', b.hotel_name,
      'dropoff_hotel_name', b.dropoff_hotel_name,
      'pickup_location', b.pickup_location,
      'pickup_address', b.pickup_address,
      'dropoff_location', b.dropoff_location,
      'dropoff_address', b.dropoff_address,
      'pickup_date', b.pickup_date,
      'pickup_time', b.pickup_time,
      'flight_number', b.flight_number,
      'flight_arrival_time', b.flight_arrival_time,
      'return_date', b.return_date,
      'return_pickup_time', b.return_pickup_time,
      'return_flight_number', b.return_flight_number,
      'return_flight_departure_time', b.return_flight_departure_time,
      'service_end_date', b.service_end_date,
      'departure_flight_number', b.departure_flight_number,
      'departure_flight_time', b.departure_flight_time,
      'manual_return_of_ref', b.manual_return_of_ref,
      'guests', b.guests,
      'vehicle_type', b.vehicle_type,
      'luggage_count', b.luggage_count,
      'golf_bag_count', b.golf_bag_count,
      'stroller_count', b.stroller_count,
      'child_seat_count', b.child_seat_count,
      'child_ages', b.child_ages,
      'notes', b.notes,
      'payment_method', b.payment_method,
      'price_eur', case when b.payment_method = 'cash' then b.price_eur end
    ))
    from public.bookings b
    where b.status in ('pending', 'paid', 'confirmed', 'in_transit', 'completed')
      and greatest(b.pickup_date, b.return_date, b.service_end_date)
        >= (now() at time zone 'Europe/Istanbul')::date
  ), '[]'::jsonb) end;
$$;

revoke all on function public.driver_trips(uuid) from public;
grant execute on function public.driver_trips(uuid) to anon, authenticated;
