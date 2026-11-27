-- FastBudget mirror schema (generated from Fast Budget .bak, user_version 49)

create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

create table public.account (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  "_id" bigint not null,
  name text not null,
  value double precision,
  initial_funds double precision,
  creation_date bigint,
  notes text,
  use_account bigint,
  position bigint,
  currency text not null,
  exchange_rate double precision,
  "onlineId" text,
  "syncState" bigint,
  automatic_exrate_update bigint default 0,
  creation_time_ms bigint default 0,
  last_edit_time_ms bigint default 0,
  bank_sync_id text,
  bank_sync_connection_id text,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, "_id")
);
create index on public.account (user_id, updated_at);
create trigger set_updated_at before update on public.account for each row execute function public.set_updated_at();
alter table public.account enable row level security;
create policy owner_all on public.account for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table public.account_values_cache (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  "_id" bigint not null,
  related_account_id bigint,
  related_account_online_id text,
  related_account_name text,
  value_at_date double precision,
  last_date_used bigint,
  "syncState" bigint,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, "_id")
);
create index on public.account_values_cache (user_id, updated_at);
create trigger set_updated_at before update on public.account_values_cache for each row execute function public.set_updated_at();
alter table public.account_values_cache enable row level security;
create policy owner_all on public.account_values_cache for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table public.bank_sync_table (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  "_id" bigint not null,
  connection_id text,
  connection_status text,
  creation_date_ms bigint,
  last_update_ms bigint,
  last_online_check_ms bigint,
  provider_code text,
  provider_name text,
  country_code_2 text,
  last_attempt_error_class text,
  last_attempt_error_mex text,
  last_attempt_finished bigint,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, "_id")
);
create index on public.bank_sync_table (user_id, updated_at);
create trigger set_updated_at before update on public.bank_sync_table for each row execute function public.set_updated_at();
alter table public.bank_sync_table enable row level security;
create policy owner_all on public.bank_sync_table for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table public.budget (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  "_id" bigint not null,
  category text not null,
  value double precision,
  time bigint,
  position bigint,
  name text not null,
  icon_name text,
  icon_id bigint,
  date_from double precision,
  date_to double precision,
  duration_in_days bigint,
  repeat bigint,
  stop_days bigint,
  "onlineId" text,
  "syncState" bigint,
  creation_time_ms bigint default 0,
  last_edit_time_ms bigint default 0,
  account text default '',
  old_periods text default '',
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, "_id")
);
create index on public.budget (user_id, updated_at);
create trigger set_updated_at before update on public.budget for each row execute function public.set_updated_at();
alter table public.budget enable row level security;
create policy owner_all on public.budget for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table public.categories_table (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  "_id" bigint not null,
  name text not null,
  ei bigint,
  icon_name text not null,
  icon_in_apk bigint,
  parent_id bigint,
  position bigint,
  creation_time_ms bigint,
  last_edit_time_ms bigint,
  "onlineId" text,
  "syncState" bigint,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, "_id")
);
create index on public.categories_table (user_id, updated_at);
create trigger set_updated_at before update on public.categories_table for each row execute function public.set_updated_at();
alter table public.categories_table enable row level security;
create policy owner_all on public.categories_table for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table public.category_expense (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  "_id" bigint not null,
  name text not null,
  picture_string text not null,
  picture_int bigint,
  position bigint,
  "onlineId" text,
  "syncState" bigint,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, "_id")
);
create index on public.category_expense (user_id, updated_at);
create trigger set_updated_at before update on public.category_expense for each row execute function public.set_updated_at();
alter table public.category_expense enable row level security;
create policy owner_all on public.category_expense for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table public.category_income (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  "_id" bigint not null,
  name text not null,
  picture_string text not null,
  picture_int bigint,
  position bigint,
  "onlineId" text,
  "syncState" bigint,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, "_id")
);
create index on public.category_income (user_id, updated_at);
create trigger set_updated_at before update on public.category_income for each row execute function public.set_updated_at();
alter table public.category_income enable row level security;
create policy owner_all on public.category_income for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table public.credit_cards (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  "_id" bigint not null,
  name text not null,
  associated_account text not null,
  amount_limit double precision,
  interest_rate double precision,
  starting_day bigint,
  payment_day bigint,
  last_payment_date bigint,
  position bigint,
  currency text,
  exchange_rate double precision,
  notes text,
  creation_date bigint,
  "onlineId" text,
  "syncState" bigint,
  use_account bigint default 1,
  creation_time_ms bigint default 0,
  last_edit_time_ms bigint default 0,
  value double precision default 0,
  limit_and_scheduled_tr bigint default 0,
  card_type bigint default 0,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, "_id")
);
create index on public.credit_cards (user_id, updated_at);
create trigger set_updated_at before update on public.credit_cards for each row execute function public.set_updated_at();
alter table public.credit_cards enable row level security;
create policy owner_all on public.credit_cards for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table public.debts (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  "_id" bigint not null,
  type bigint,
  account text not null,
  value double precision,
  repaid_amount double precision,
  date bigint,
  payback_date bigint,
  from_to text not null,
  notes text,
  transaction_ids text,
  position bigint,
  creation_time_ms bigint,
  last_edit_time_ms bigint,
  "onlineId" text,
  "syncState" bigint,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, "_id")
);
create index on public.debts (user_id, updated_at);
create trigger set_updated_at before update on public.debts for each row execute function public.set_updated_at();
alter table public.debts enable row level security;
create policy owner_all on public.debts for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table public."deletedObjects" (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  "_id" bigint not null,
  "objectType" bigint,
  "objectDeleteDate" bigint,
  "onlineId" text not null,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, "_id")
);
create index on public."deletedObjects" (user_id, updated_at);
create trigger set_updated_at before update on public."deletedObjects" for each row execute function public.set_updated_at();
alter table public."deletedObjects" enable row level security;
create policy owner_all on public."deletedObjects" for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table public.income_or_expense (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  "_id" bigint not null,
  i_e bigint,
  value double precision,
  category text,
  account text not null,
  date bigint,
  from_or_to text,
  notes text,
  photo text,
  exchange_rate double precision,
  used bigint,
  "onlineId" text,
  "syncState" bigint,
  added_from text,
  creation_time_ms bigint default 0,
  last_edit_time_ms bigint default 0,
  bank_sync_id text,
  bs_category text,
  bs_state bigint default 0,
  value_date bigint default 0,
  checked bigint default 0,
  is_refund bigint default 0,
  multi_category text,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, "_id")
);
create index on public.income_or_expense (user_id, updated_at);
create trigger set_updated_at before update on public.income_or_expense for each row execute function public.set_updated_at();
alter table public.income_or_expense enable row level security;
create policy owner_all on public.income_or_expense for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table public.pending_conf_trs (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  "_id" bigint not null,
  parent_id bigint,
  linked_id bigint,
  type bigint,
  value double precision,
  category text,
  multi_category text,
  is_refund bigint,
  account text not null,
  date bigint,
  from_or_to text,
  notes text,
  file_name text,
  creation_time_ms bigint,
  last_edit_time_ms bigint,
  "onlineId" text,
  "syncState" bigint,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, "_id")
);
create index on public.pending_conf_trs (user_id, updated_at);
create trigger set_updated_at before update on public.pending_conf_trs for each row execute function public.set_updated_at();
alter table public.pending_conf_trs enable row level security;
create policy owner_all on public.pending_conf_trs for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table public.recurrent_income_or_expense (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  "_id" bigint not null,
  i_e bigint,
  name text,
  value double precision not null,
  category text,
  account text,
  from_or_to text,
  notes text,
  position bigint,
  "onlineId" text,
  "syncState" bigint,
  creation_time_ms bigint default 0,
  last_edit_time_ms bigint default 0,
  multi_category text,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, "_id")
);
create index on public.recurrent_income_or_expense (user_id, updated_at);
create trigger set_updated_at before update on public.recurrent_income_or_expense for each row execute function public.set_updated_at();
alter table public.recurrent_income_or_expense enable row level security;
create policy owner_all on public.recurrent_income_or_expense for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table public.rules_table (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  "_id" bigint not null,
  rule_name text,
  rule_keyword text,
  rule_category text,
  rule_apply_to bigint,
  rule_position bigint,
  creation_time_ms bigint,
  last_edit_time_ms bigint,
  "onlineId" text,
  "syncState" bigint,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, "_id")
);
create index on public.rules_table (user_id, updated_at);
create trigger set_updated_at before update on public.rules_table for each row execute function public.set_updated_at();
alter table public.rules_table enable row level security;
create policy owner_all on public.rules_table for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table public.scheduled_transaction (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  "_id" bigint not null,
  i_e bigint,
  repeat_every bigint,
  period bigint,
  number_of_repeat bigint,
  next_date bigint,
  value double precision,
  category text not null,
  account text not null,
  from_or_to text,
  notes text,
  photo text,
  reminder bigint,
  "onlineId" text,
  "syncState" bigint,
  creation_time_ms bigint default 0,
  last_edit_time_ms bigint default 0,
  linked_obj_id bigint default 0,
  is_refund bigint default 0,
  multi_category text,
  creation_policy bigint default 0,
  is_subs bigint default 0,
  recurring_day bigint default 0,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, "_id")
);
create index on public.scheduled_transaction (user_id, updated_at);
create trigger set_updated_at before update on public.scheduled_transaction for each row execute function public.set_updated_at();
alter table public.scheduled_transaction enable row level security;
create policy owner_all on public.scheduled_transaction for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create index on public.income_or_expense (user_id, account, date);

insert into storage.buckets (id, name, public) values ('fb-templates', 'fb-templates', false) on conflict (id) do nothing;
create policy fb_templates_select on storage.objects for select to authenticated using (bucket_id = 'fb-templates' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy fb_templates_insert on storage.objects for insert to authenticated with check (bucket_id = 'fb-templates' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy fb_templates_update on storage.objects for update to authenticated using (bucket_id = 'fb-templates' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy fb_templates_delete on storage.objects for delete to authenticated using (bucket_id = 'fb-templates' and (storage.foldername(name))[1] = (select auth.uid())::text);
