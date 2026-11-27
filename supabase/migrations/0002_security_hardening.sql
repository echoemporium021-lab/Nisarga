-- Nisarga hardening and performance refinements (already applied to hosted project).
drop policy if exists "Profile owner can manage profile" on public.profiles;
create policy "Profile owner inserts own profile" on public.profiles
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Profile owner updates own profile" on public.profiles
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Profile owner deletes own profile" on public.profiles
  for delete to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Public can view published profiles" on public.profiles;
create policy "Public can view published profiles" on public.profiles
  for select to anon, authenticated using (is_public = true or (select auth.uid()) = user_id);
drop policy if exists "Owner manages private contact details" on public.profile_contact_details;
create policy "Owner manages private contact details" on public.profile_contact_details
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Participants read connection requests" on public.connection_requests;
create policy "Participants read connection requests" on public.connection_requests
  for select to authenticated using ((select auth.uid()) = requester_id or (select auth.uid()) = recipient_id);
drop policy if exists "Users send their own requests" on public.connection_requests;
create policy "Users send their own requests" on public.connection_requests
  for insert to authenticated with check ((select auth.uid()) = requester_id and status = 'pending');
drop policy if exists "Participants update pending requests" on public.connection_requests;
create policy "Participants update pending requests" on public.connection_requests
  for update to authenticated
  using ((select auth.uid()) = recipient_id or (select auth.uid()) = requester_id)
  with check ((select auth.uid()) = recipient_id or (select auth.uid()) = requester_id);
drop policy if exists "Connections visible to participants" on public.connections;
create policy "Connections visible to participants" on public.connections
  for select to authenticated using ((select auth.uid()) = user_a or (select auth.uid()) = user_b);
grant select on public.profiles to anon, authenticated;
grant insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.profile_contact_details to authenticated;
grant select, insert, update, delete on public.connection_requests to authenticated;
grant select on public.connections to authenticated;
create index if not exists connection_requests_requester_idx on public.connection_requests(requester_id);
create index if not exists connection_requests_recipient_idx on public.connection_requests(recipient_id);
create index if not exists connections_user_b_idx on public.connections(user_b);
revoke all on function public.sync_connection_from_request() from public, anon, authenticated;
