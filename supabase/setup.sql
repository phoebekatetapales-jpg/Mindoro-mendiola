-- Mendiola Lots: online reservation requests
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.

-- 1. Requests sent from the website's site plan.
create table if not exists public.reservation_requests (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name       text not null check (char_length(name) between 2 and 120),
  phone      text not null check (char_length(phone) between 5 and 40),
  email      text check (email is null or char_length(email) <= 160),
  lot        text not null check (char_length(lot) between 1 and 200),
  block      int  check (block is null or block between 1 and 99),
  lot_no     int  check (lot_no is null or lot_no between 1 and 999),
  actions    text check (actions is null or char_length(actions) <= 200),
  message    text check (message is null or char_length(message) <= 1000)
);
alter table public.reservation_requests enable row level security;

-- 2. Who may read requests: dashboard owners (Supabase Auth users you add below).
create table if not exists public.dashboard_admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.dashboard_admins enable row level security;
drop policy if exists "admins see themselves" on public.dashboard_admins;
create policy "admins see themselves" on public.dashboard_admins
  for select to authenticated using (user_id = auth.uid());

-- 3. Rules: anyone can send a request; only dashboard owners can read or delete them.
drop policy if exists "visitors send requests" on public.reservation_requests;
create policy "visitors send requests" on public.reservation_requests
  for insert to anon, authenticated with check (true);
drop policy if exists "owners read requests" on public.reservation_requests;
create policy "owners read requests" on public.reservation_requests
  for select to authenticated using (exists (select 1 from public.dashboard_admins a where a.user_id = auth.uid()));
drop policy if exists "owners delete requests" on public.reservation_requests;
create policy "owners delete requests" on public.reservation_requests
  for delete to authenticated using (exists (select 1 from public.dashboard_admins a where a.user_id = auth.uid()));

revoke all on public.reservation_requests from anon, authenticated;
grant insert on public.reservation_requests to anon, authenticated;
grant select, delete on public.reservation_requests to authenticated;
revoke all on public.dashboard_admins from anon, authenticated;
grant select on public.dashboard_admins to authenticated;

-- 4. After creating your owner login (Authentication -> Users -> Add user),
--    make it a dashboard owner. Replace the email, then run just this line:
-- insert into public.dashboard_admins (user_id) select id from auth.users where email = 'you@example.com';
