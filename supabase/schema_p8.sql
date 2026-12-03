-- P8: words remembered by Quick entry, shared between devices. Not part of the .bak.
create table if not exists public.quick_word (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  word text not null,
  type text not null check (type in ('expense', 'income')),
  category text not null,
  account text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, word)
);
alter table public.quick_word enable row level security;
drop policy if exists owner_all on public.quick_word;
create policy owner_all on public.quick_word for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.quick_word to authenticated;
