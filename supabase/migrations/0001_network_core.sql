-- Nisarga Phase 2/3 database: profiles, connection requests, consented contact exchange.
-- Run only after connecting the project's Supabase database.

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  slug text not null unique,
  display_name text not null,
  headline text,
  company text,
  location text,
  website text,
  about text,
  avatar_url text,
  is_public boolean not null default true,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint profiles_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

create table if not exists public.profile_contact_details (
  user_id uuid primary key references public.profiles(user_id) on delete cascade,
  email text,
  phone text,
  share_email_with_connections boolean not null default false,
  share_phone_with_connections boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.connection_requests (
  id uuid primary primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(user_id) on delete cascade,
  recipient_id uuid not null references public.profiles(user_id) on delete cascade,
  message text,
  status text not null default 'pending' check (status in ('pending','accepted','declined','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint connection_requests_not_self check (requester_id <> recipient_id)
);
create unique index if not exists connection_requests_pair_unique
  on public.connection_requests (least(requester_id, recipient_id), greatest(requester_id, recipient_id));

create table if not exists public.connections (
  user_a uuid not null references public.profiles(user_id) on delete cascade,
  user_b uuid not null references public.profiles(user_id) on delete cascade,
  connected_at timestamptz not null default now(),
  primary key (user_a,user_b),
  constraint connections_order check (user_a < user_b),
  constraint connections_not_self check (user_a <> user_b)
);

alter table public.profiles enable row level security;
alter table public.profile_contact_details enable row level security;
alter table public.connection_requests enable row level security;
alter table public.connections enable row level security;

drop policy if exists "Profile owner can manage profile" on public.profiles;
create policy "Profile owner can manage profile" on public.profiles
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Public can view published profiles" on public.profiles;
create policy "Public can view published profiles" on public.profiles
  for select to anon, authenticated using (is_public = true);

drop policy if exists "Owner manages private contact details" on public.profile_contact_details;
create policy "Owner manages private contact details" on public.profile_contact_details
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Participants read connection requests" on public.connection_requests;
create policy "Participants read connection requests" on public.connection_requests
  for select to authenticated using (auth.uid() = requester_id or auth.uid() = recipient_id);
drop policy if exists "Users send their own requests" on public.connection_requests;
create policy "Users send their own requests" on public.connection_requests
  for insert to authenticated with check (auth.uid() = requester_id and status = 'pending');
drop policy if exists "Recipient can respond to request" on public.connection_requests;
create policy "Recipient can respond to request" on public.connection_requests
  for update to authenticated using (auth.uid() = recipient_id)
  with check (auth.uid() = recipient_id and requester_id = requester_id and recipient_id = recipient_id);

drop policy if exists "Connections visible to participants" on public.connections;
create policy "Connections visible to participants" on public.connections
  for select to authenticated using (auth.uid() = user_a or auth.uid() = user_b);

create or replace function public.sync_connection_from_request()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.status = 'accepted' and (old.status is distinct from 'accepted') then
    insert into public.connections(user_a,user_b)
    values (least(new.requester_id,new.recipient_id), greatest(new.requester_id,new.recipient_id))
    on conflict do nothing;
  end if;
  return new;
end;
$$;
drop trigger if exists connection_request_accept_sync on public.connection_requests;
create trigger connection_request_accept_sync
  after update of status on public.connection_requests
  for each row execute function public.sync_connection_from_request();

-- This view intentionally excludes email and phone. It only exposes fields meant for public profiles.
create or replace view public.public_profiles
with (security_invoker = true)
as
select user_id, slug, display_name, headline, company, location, website, about, avatar_url, updated_at
from public.profiles
where is_public = true;

-- Returns contact details only to an authenticated person with an accepted connection,
-- and only for fields that the profile owner has explicitly opted to share.
create or replace function public.get_connection_contact(target_user_id uuid)
returns table (email text, phone text)
language sql stable security definer set search_path = public
as $$
  select
    case when details.share_email_with_connections then details.email else null end,
    case when details.share_phone_with_connections then details.phone else null end
  from public.profile_contact_details details
  join public.connections conn
    on (conn.user_a = auth.uid() and conn.user_b = target_user_id)
    or (conn.user_b = auth.uid() and conn.user_a = target_user_id)
  where details.user_id = target_user_id
    and auth.uid() is not null
$$;

grant select on public.public_profiles to anon, authenticated;
grant execute on function public.get_connection_contact(uuid) to authenticated;

-- Restrict request updates to the recipient accepting/declining or requester cancelling.
create or replace function public.guard_connection_request_update()
returns trigger language plpgsql
as $$
begin
  if new.requester_id <> old.requester_id or new.recipient_id <> old.recipient_id
     or new.created_at <> old.created_at then
    raise exception 'Connection participants and creation time cannot be changed';
  end if;
  if old.status <> 'pending' then
    raise exception 'Only pending requests can be changed';
  end if;
  if auth.uid() = old.recipient_id then
    if new.status not in ('accepted','declined') or new.message is distinct from old.message then
      raise exception 'Recipient can only accept or decline a pending request';
    end if;
  elsif auth.uid() = old.requester_id then
    if new.status <> 'cancelled' or new.message is distinct from old.message then
      raise exception 'Requester can only cancel a pending request';
    end if;
  else
    raise exception 'Not a participant in this request';
  end if;
  return new;
end;
$$;
drop trigger if exists connection_request_update_guard on public.connection_requests;
create trigger connection_request_update_guard
  before update on public.connection_requests
  for each row execute function public.guard_connection_request_update();

drop policy if exists "Recipient can respond to request" on public.connection_requests;
drop policy if exists "Participants update pending requests" on public.connection_requests;
create policy "Participants update pending requests" on public.connection_requests
  for update to authenticated
  using (auth.uid() = recipient_id or auth.uid() = requester_id)
  with check (auth.uid() = recipient_id or auth.uid() = requester_id);
