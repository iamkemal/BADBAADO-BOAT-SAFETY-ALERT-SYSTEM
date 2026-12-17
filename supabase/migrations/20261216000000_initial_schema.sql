create extension if not exists "pgcrypto";

create type public.user_role as enum ('fisherman','owner','family','admin');
create type public.boat_status as enum ('active','review','inactive','suspended');
create type public.assignment_status as enum ('active','pending','removed');
create type public.link_status as enum ('pending','approved','rejected','removed');
create type public.sync_status as enum ('pending','sent','server_confirmed','failed');
create type public.alert_status as enum ('pending','sent','server_confirmed','closed','failed');
create type public.subscription_status as enum ('inactive','active','expired','cancelled');
create type public.payment_status as enum ('pending','verified','rejected');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  phone text,
  role public.user_role not null,
  status text not null default 'active',
  language text not null default 'en',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.fishermen (
  id uuid primary key references public.profiles(id) on delete cascade,
  profile_completed boolean not null default false,
  emergency_phone text
);

create table public.boat_owners (
  id uuid primary key references public.profiles(id) on delete cascade,
  company_name text
);

create table public.family_members (
  id uuid primary key references public.profiles(id) on delete cascade
);

create table public.boats (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.boat_owners(id),
  name text not null,
  registration_number text not null unique,
  description text,
  image_url text,
  status public.boat_status not null default 'review',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.boat_assignments (
  id uuid primary key default gen_random_uuid(),
  boat_id uuid not null references public.boats(id) on delete cascade,
  fisherman_id uuid not null references public.fishermen(id) on delete cascade,
  status public.assignment_status not null default 'pending',
  assigned_at timestamptz not null default now(),
  unique (boat_id, fisherman_id)
);

create table public.family_links (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.family_members(id) on delete cascade,
  fisherman_id uuid not null references public.fishermen(id) on delete cascade,
  status public.link_status not null default 'pending',
  requested_at timestamptz not null default now(),
  approved_at timestamptz,
  unique (family_id, fisherman_id)
);

create table public.location_records (
  id uuid primary key default gen_random_uuid(),
  fisherman_id uuid not null references public.fishermen(id),
  boat_id uuid references public.boats(id),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  recorded_at timestamptz not null,
  server_synced_at timestamptz,
  sync_status public.sync_status not null default 'pending',
  idempotency_key text not null unique,
  created_at timestamptz not null default now()
);

create table public.emergency_alerts (
  id uuid primary key default gen_random_uuid(),
  fisherman_id uuid not null references public.fishermen(id),
  boat_id uuid references public.boats(id),
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  status public.alert_status not null default 'pending',
  recorded_at timestamptz not null,
  server_confirmed_at timestamptz,
  idempotency_key text not null unique,
  created_at timestamptz not null default now()
);

create table public.weather_snapshots (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  area text not null,
  payload jsonb not null,
  fetched_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  title text not null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan text not null,
  status public.subscription_status not null default 'inactive',
  start_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  subscription_id uuid references public.subscriptions(id),
  amount numeric(10,2) not null check (amount >= 0),
  currency text not null default 'USD',
  status public.payment_status not null default 'pending',
  recorded_by uuid references public.profiles(id),
  verified_at timestamptz,
  reference text,
  created_at timestamptz not null default now()
);

create table public.system_activity (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id),
  action text not null,
  entity_type text,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index location_records_boat_time_idx on public.location_records (boat_id, recorded_at desc);
create index emergency_alerts_time_idx on public.emergency_alerts (recorded_at desc);
create index notifications_recipient_idx on public.notifications (recipient_id, created_at desc);

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  selected_role public.user_role;
begin
  selected_role := case
    when new.raw_user_meta_data ->> 'role' in ('fisherman', 'owner', 'family')
      then (new.raw_user_meta_data ->> 'role')::public.user_role
    else 'fisherman'::public.user_role
  end;

  insert into public.profiles (id, full_name, role)
  values (new.id, coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(new.email, '@', 1)), selected_role);

  if selected_role = 'fisherman' then
    insert into public.fishermen (id) values (new.id);
  elsif selected_role = 'owner' then
    insert into public.boat_owners (id) values (new.id);
  elsif selected_role = 'family' then
    insert into public.family_members (id) values (new.id);
  end if;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_auth_user();

alter table public.profiles enable row level security;
alter table public.fishermen enable row level security;
alter table public.boat_owners enable row level security;
alter table public.family_members enable row level security;
alter table public.boats enable row level security;
alter table public.boat_assignments enable row level security;
alter table public.family_links enable row level security;
alter table public.location_records enable row level security;
alter table public.emergency_alerts enable row level security;
alter table public.weather_snapshots enable row level security;
alter table public.notifications enable row level security;
alter table public.subscriptions enable row level security;
alter table public.payments enable row level security;
alter table public.system_activity enable row level security;

create or replace function public.is_admin() returns boolean language sql stable security definer as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create policy "profiles read self or admin" on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy "profiles update self" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
create policy "profiles read authorized relationships" on public.profiles for select using (
  exists (
    select 1 from public.boat_assignments ba
    join public.boats b on b.id = ba.boat_id
    where ba.fisherman_id = profiles.id and ba.status = 'active' and b.owner_id = auth.uid()
  ) or exists (
    select 1 from public.family_links fl
    where fl.fisherman_id = profiles.id and fl.family_id = auth.uid() and fl.status = 'approved'
  )
);
create policy "boats owner read" on public.boats for select using (owner_id = auth.uid() or public.is_admin());
create policy "boats assigned fisherman and linked family read" on public.boats for select using (
  exists (
    select 1 from public.boat_assignments ba
    where ba.boat_id = boats.id and ba.fisherman_id = auth.uid() and ba.status = 'active'
  ) or exists (
    select 1 from public.boat_assignments ba
    join public.family_links fl on fl.fisherman_id = ba.fisherman_id
    where ba.boat_id = boats.id and fl.family_id = auth.uid() and fl.status = 'approved' and ba.status = 'active'
  )
);
create policy "boats owner write" on public.boats for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "boat assignments authorized read" on public.boat_assignments for select using (
  fisherman_id = auth.uid() or public.is_admin() or exists (
    select 1 from public.boats b where b.id = boat_assignments.boat_id and b.owner_id = auth.uid()
  )
);
create policy "boat owners create assignments" on public.boat_assignments for insert with check (
  exists (select 1 from public.boats b where b.id = boat_assignments.boat_id and b.owner_id = auth.uid())
);
create policy "family links participants read" on public.family_links for select using (
  family_id = auth.uid() or fisherman_id = auth.uid() or public.is_admin()
);
create policy "family members request links" on public.family_links for insert with check (family_id = auth.uid());
create policy "fishermen decide family links" on public.family_links for update using (fisherman_id = auth.uid() or public.is_admin()) with check (fisherman_id = auth.uid() or public.is_admin());
create policy "fishermen profile read" on public.fishermen for select using (
  id = auth.uid() or public.is_admin() or exists (
    select 1 from public.boat_assignments ba join public.boats b on b.id = ba.boat_id
    where ba.fisherman_id = fishermen.id and ba.status = 'active' and b.owner_id = auth.uid()
  ) or exists (
    select 1 from public.family_links fl
    where fl.fisherman_id = fishermen.id and fl.family_id = auth.uid() and fl.status = 'approved'
  )
);
create policy "owner profile own read" on public.boat_owners for select using (id = auth.uid() or public.is_admin());
create policy "family profile own read" on public.family_members for select using (id = auth.uid() or public.is_admin());
create policy "locations fisherman read" on public.location_records for select using (
  fisherman_id = auth.uid() or public.is_admin() or exists (
    select 1 from public.boat_assignments ba
    join public.boats b on b.id = ba.boat_id
    where ba.fisherman_id = location_records.fisherman_id and ba.status = 'active' and b.owner_id = auth.uid()
  ) or exists (
    select 1 from public.family_links fl
    where fl.fisherman_id = location_records.fisherman_id and fl.family_id = auth.uid() and fl.status = 'approved'
  )
);
create policy "locations fisherman insert" on public.location_records for insert with check (fisherman_id = auth.uid());
create policy "alerts authorized read" on public.emergency_alerts for select using (
  fisherman_id = auth.uid() or public.is_admin() or exists (
    select 1 from public.boat_assignments ba join public.boats b on b.id = ba.boat_id
    where ba.fisherman_id = emergency_alerts.fisherman_id and ba.status = 'active' and b.owner_id = auth.uid()
  ) or exists (
    select 1 from public.family_links fl
    where fl.fisherman_id = emergency_alerts.fisherman_id and fl.family_id = auth.uid() and fl.status = 'approved'
  )
);
create policy "alerts fisherman insert" on public.emergency_alerts for insert with check (fisherman_id = auth.uid());
create policy "notifications own" on public.notifications for all using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());
create policy "weather snapshots authenticated read" on public.weather_snapshots for select using (auth.uid() is not null);
create policy "subscriptions own read" on public.subscriptions for select using (user_id = auth.uid() or public.is_admin());
create policy "payments own read" on public.payments for select using (user_id = auth.uid() or public.is_admin());
create policy "payments admin manage" on public.payments for all using (public.is_admin()) with check (public.is_admin());
create policy "activity admin read" on public.system_activity for select using (public.is_admin());
create policy "activity insert self" on public.system_activity for insert with check (actor_id = auth.uid());

revoke update on public.profiles from authenticated;
grant update (full_name, phone, language, updated_at) on public.profiles to authenticated;

create or replace function public.submit_location(
  p_latitude double precision,
  p_longitude double precision,
  p_recorded_at timestamptz,
  p_idempotency_key text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  assigned_boat uuid;
  result_id uuid;
begin
  if caller is null or not exists (select 1 from public.fishermen where id = caller) then
    raise exception 'Only an authenticated fisherman may submit a location';
  end if;
  if p_latitude is null or p_longitude is null or p_latitude not between -90 and 90 or p_longitude not between -180 and 180 then
    raise exception 'Invalid GPS coordinates';
  end if;
  if p_recorded_at is null or p_recorded_at > now() + interval '5 minutes' or p_idempotency_key is null then
    raise exception 'Invalid location timestamp or idempotency key';
  end if;

  select ba.boat_id into assigned_boat
  from public.boat_assignments ba
  where ba.fisherman_id = caller and ba.status = 'active'
  order by ba.assigned_at desc
  limit 1;

  insert into public.location_records (
    fisherman_id, boat_id, latitude, longitude, recorded_at,
    server_synced_at, sync_status, idempotency_key
  ) values (
    caller, assigned_boat, p_latitude, p_longitude, p_recorded_at,
    now(), 'server_confirmed', p_idempotency_key
  ) on conflict (idempotency_key) do nothing;

  select id into result_id
  from public.location_records
  where idempotency_key = p_idempotency_key and fisherman_id = caller;
  if result_id is null then
    raise exception 'The idempotency key belongs to a different record';
  end if;
  return result_id;
end;
$$;

create or replace function public.submit_emergency_alert(
  p_latitude double precision,
  p_longitude double precision,
  p_recorded_at timestamptz,
  p_idempotency_key text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  assigned_boat uuid;
  result_id uuid;
begin
  if caller is null or not exists (select 1 from public.fishermen where id = caller) then
    raise exception 'Only an authenticated fisherman may send an SOS';
  end if;
  if (p_latitude is null) <> (p_longitude is null)
     or (p_latitude is not null and (p_latitude not between -90 and 90 or p_longitude not between -180 and 180)) then
    raise exception 'Invalid GPS coordinates';
  end if;
  if p_recorded_at is null or p_recorded_at > now() + interval '5 minutes' or p_idempotency_key is null then
    raise exception 'Invalid alert timestamp or idempotency key';
  end if;

  select ba.boat_id into assigned_boat
  from public.boat_assignments ba
  where ba.fisherman_id = caller and ba.status = 'active'
  order by ba.assigned_at desc
  limit 1;

  insert into public.emergency_alerts (
    fisherman_id, boat_id, latitude, longitude, status,
    recorded_at, server_confirmed_at, idempotency_key
  ) values (
    caller, assigned_boat, p_latitude, p_longitude, 'server_confirmed',
    p_recorded_at, now(), p_idempotency_key
  ) on conflict (idempotency_key) do nothing;

  select id into result_id
  from public.emergency_alerts
  where idempotency_key = p_idempotency_key and fisherman_id = caller;
  if result_id is null then
    raise exception 'The idempotency key belongs to a different alert';
  end if;

  insert into public.notifications (recipient_id, type, title, body)
  select distinct recipients.recipient_id, 'emergency', 'Emergency SOS received',
    'An emergency SOS has been received for an assigned fisherman.'
  from (
    select b.owner_id as recipient_id
    from public.boat_assignments ba
    join public.boats b on b.id = ba.boat_id
    where ba.fisherman_id = caller and ba.status = 'active'
    union
    select fl.family_id
    from public.family_links fl
    where fl.fisherman_id = caller and fl.status = 'approved'
  ) recipients
  where recipients.recipient_id <> caller;

  return result_id;
end;
$$;

revoke all on function public.submit_location(double precision, double precision, timestamptz, text) from public, anon;
revoke all on function public.submit_emergency_alert(double precision, double precision, timestamptz, text) from public, anon;
grant execute on function public.submit_location(double precision, double precision, timestamptz, text) to authenticated;
grant execute on function public.submit_emergency_alert(double precision, double precision, timestamptz, text) to authenticated;
