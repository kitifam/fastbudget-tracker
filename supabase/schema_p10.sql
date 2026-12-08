-- P10: credit card due dates the user chose to skip (already paid outside the app), so Bills and the push digest stop reminding. Not part of the .bak.
create table if not exists public.card_reminder_skip (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  card text not null,
  due date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, card, due)
);
alter table public.card_reminder_skip enable row level security;
drop policy if exists owner_all on public.card_reminder_skip;
create policy owner_all on public.card_reminder_skip for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.card_reminder_skip to authenticated;
