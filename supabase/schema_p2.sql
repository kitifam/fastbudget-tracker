create table public.fb_meta (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  import_id uuid,
  status text not null default 'ready',
  imported_at timestamptz not null default now(),
  source_file text
);
alter table public.fb_meta enable row level security;
create policy owner_all on public.fb_meta for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create or replace function public.fb_clear_user_data() returns void
language plpgsql security invoker set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated'; end if;
  delete from public.account where user_id = uid;
  delete from public.account_values_cache where user_id = uid;
  delete from public.bank_sync_table where user_id = uid;
  delete from public.budget where user_id = uid;
  delete from public.categories_table where user_id = uid;
  delete from public.category_expense where user_id = uid;
  delete from public.category_income where user_id = uid;
  delete from public.credit_cards where user_id = uid;
  delete from public.debts where user_id = uid;
  delete from public."deletedObjects" where user_id = uid;
  delete from public.income_or_expense where user_id = uid;
  delete from public.pending_conf_trs where user_id = uid;
  delete from public.recurrent_income_or_expense where user_id = uid;
  delete from public.rules_table where user_id = uid;
  delete from public.scheduled_transaction where user_id = uid;
end $$;
revoke execute on function public.fb_clear_user_data() from public, anon;
grant execute on function public.fb_clear_user_data() to authenticated;

create or replace function public.set_imported_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.imported_at := now(); return new; end $$;
create trigger set_imported_at before insert or update on public.fb_meta for each row execute function public.set_imported_at();
