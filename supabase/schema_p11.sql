-- P11: display preferences (overview card order and settings, account order/hidden, default accounts), shared between devices. Not part of the .bak.
-- name is 'p:<pref name>' for fb_prefs and 'a:<account id>' for expense_account_prefs.
create table if not exists public.user_pref (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, name)
);
alter table public.user_pref enable row level security;
drop policy if exists owner_all on public.user_pref;
create policy owner_all on public.user_pref for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.user_pref to authenticated;
