-- P6: bill reminders (bills and alerts). Not part of the Fast Budget .bak, so import / export / GFS backups are unchanged.
-- Credit card due dates are not stored here: the Bills page derives them from the cards (payment day).
create table if not exists public.bill_reminder (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null default 'bill' check (kind in ('bill', 'alert')),
  name text not null,
  direction text not null default 'expense' check (direction in ('expense', 'income')),
  amount numeric not null default 0 check (amount >= 0),
  account text,
  category text,
  note text,
  next_date date not null,
  period text not null default 'month' check (period in ('once', 'day', 'week', 'month', 'year')),
  every int not null default 1 check (every >= 1),
  anchor_day int,
  days_before int not null default 1 check (days_before between 0 and 30),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists bill_reminder_user_next on public.bill_reminder (user_id, next_date);
drop trigger if exists set_updated_at on public.bill_reminder;
create trigger set_updated_at before update on public.bill_reminder for each row execute function public.set_updated_at();
alter table public.bill_reminder enable row level security;
drop policy if exists owner_all on public.bill_reminder;
create policy owner_all on public.bill_reminder for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.bill_reminder to authenticated;
