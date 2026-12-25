-- Account-free requests are separate from mutual account-to-account connections.
create table public.visitor_requests (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(user_id) on delete cascade,
  full_name text not null check (length(btrim(full_name)) between 1 and 90),
  company text check (length(company) <= 120),
  designation text check (length(designation) <= 100),
  website text check (length(website) <= 255 and website ~* '^https?://[^[:space:]]+$'),
  email text check (length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'),
  phone text check (phone ~ '^[+]?[0-9]{7,15}$'),
  message text check (length(message) <= 600),
  consent boolean not null check (consent),
  consented_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending','accepted','declined','blocked')),
  check (email is not null or phone is not null)
);
create index visitor_inbox on public.visitor_requests (recipient_id, consented_at desc);
create unique index visitor_by_email on public.visitor_requests (recipient_id, lower(email));
create unique index visitor_by_phone on public.visitor_requests (recipient_id, phone);

alter table public.visitor_requests enable row level security;
revoke all on public.visitor_requests from public, anon, authenticated;
grant insert (recipient_id,full_name,company,designation,website,email,phone,message,consent)
  on public.visitor_requests to anon;
grant select, update(status) on public.visitor_requests to authenticated;

create policy submit_to_published_profile on public.visitor_requests for insert to anon
  with check (consent and status='pending' and exists (
    select 1 from public.profiles p where p.user_id=recipient_id and p.is_public
  ));
create policy recipient_reads on public.visitor_requests for select to authenticated
  using (recipient_id = (select auth.uid()));
create policy recipient_decides on public.visitor_requests for update to authenticated
  using (recipient_id = (select auth.uid()) and status='pending')
  with check (recipient_id = (select auth.uid()) and status in ('accepted','declined','blocked'));

-- Only the trigger can inspect existing requests during an anonymous insert.
create schema if not exists nisarga_private;
create function nisarga_private.limit_visitor_requests() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select from public.profiles where user_id=new.recipient_id and is_public) then
    raise exception 'Profile unavailable';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.recipient_id::text, 0));
  if exists (select from public.visitor_requests
             where recipient_id=new.recipient_id
               and (lower(email)=lower(new.email) or phone=new.phone)) then
    -- Retry and blocked submissions have the same public response.
    return null;
  end if;
  if exists (select from public.visitor_requests where recipient_id=new.recipient_id
             and consented_at > now() - interval '1 minute' offset 59) then
    raise sqlstate 'PT429' using message='Please try again in a minute';
  end if;
  return new;
end
$$;
revoke all on function nisarga_private.limit_visitor_requests() from public, anon, authenticated;
create trigger check_visitor_request before insert on public.visitor_requests
  for each row execute function nisarga_private.limit_visitor_requests();
