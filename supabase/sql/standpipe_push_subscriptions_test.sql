-- TEST WEB PUSH SUBSCRIPTIONS. Run once in existing Supabase SQL Editor.
-- Only authenticated members of public.app_admins can register/read/delete their own subscriptions.
-- No public/anon access. Existing issue-report tables and functions are NOT modified.
create table if not exists public.standpipe_push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null,
  auth_key text not null,
  scope text not null default '/7GOK-FIRE/test/',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cg_push_endpoint_https check (endpoint ~ '^https://'),
  constraint cg_push_scope_test_only check (scope = '/7GOK-FIRE/test/')
);
create index if not exists cg_push_subscriptions_user_id_idx
  on public.standpipe_push_subscriptions(user_id);
alter table public.standpipe_push_subscriptions enable row level security;
revoke all on public.standpipe_push_subscriptions from anon, public;
grant select, insert, update, delete on public.standpipe_push_subscriptions to authenticated;
-- Existing app_admins.user_id membership is the sole authorization source.
drop policy if exists "cg_push_test_select_self_admin" on public.standpipe_push_subscriptions;
create policy "cg_push_test_select_self_admin"
 on public.standpipe_push_subscriptions for select to authenticated
 using (user_id = (select auth.uid()) and exists (
   select 1 from public.app_admins a where a.user_id = (select auth.uid())
 ));
drop policy if exists "cg_push_test_insert_self_admin" on public.standpipe_push_subscriptions;
create policy "cg_push_test_insert_self_admin"
 on public.standpipe_push_subscriptions for insert to authenticated
 with check (user_id = (select auth.uid()) and exists (
   select 1 from public.app_admins a where a.user_id = (select auth.uid())
 ));
drop policy if exists "cg_push_test_update_self_admin" on public.standpipe_push_subscriptions;
create policy "cg_push_test_update_self_admin"
 on public.standpipe_push_subscriptions for update to authenticated
 using (user_id = (select auth.uid()) and exists (
   select 1 from public.app_admins a where a.user_id = (select auth.uid())
 ))
 with check (user_id = (select auth.uid()) and exists (
   select 1 from public.app_admins a where a.user_id = (select auth.uid())
 ));
drop policy if exists "cg_push_test_delete_self_admin" on public.standpipe_push_subscriptions;
create policy "cg_push_test_delete_self_admin"
 on public.standpipe_push_subscriptions for delete to authenticated
 using (user_id = (select auth.uid()) and exists (
   select 1 from public.app_admins a where a.user_id = (select auth.uid())
 ));
