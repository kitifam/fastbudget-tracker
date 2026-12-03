-- P9: which account a slip's visible digits belong to, shared between devices. Not part of the .bak.
create table if not exists public.quick_slip_account (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  side text not null check (side in ('from', 'to')),
  key text not null,
  account text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, side, key)
);
alter table public.quick_slip_account enable row level security;
drop policy if exists owner_all on public.quick_slip_account;
create policy owner_all on public.quick_slip_account for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.quick_slip_account to authenticated;
