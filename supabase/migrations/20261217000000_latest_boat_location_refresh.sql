create or replace function public.get_latest_boat_locations()
returns table (
  boat_id uuid,
  latitude double precision,
  longitude double precision,
  recorded_at timestamptz
)
language sql
stable
security invoker
set search_path = public
as $$
  select distinct on (locations.boat_id)
    locations.boat_id,
    locations.latitude,
    locations.longitude,
    locations.recorded_at
  from public.location_records as locations
  where locations.boat_id is not null
    and locations.sync_status = 'server_confirmed'
  order by locations.boat_id, locations.recorded_at desc, locations.created_at desc;
$$;

revoke all on function public.get_latest_boat_locations() from public, anon;
grant execute on function public.get_latest_boat_locations() to authenticated;
