-- P3: write RPCs for income/expense, transfers, card payments (Fast Budget semantics)

create or replace function public.fb_now_ms() returns bigint
language sql stable set search_path = '' as $$
  select (extract(epoch from clock_timestamp()) * 1000)::bigint
$$;

create or replace function public.fb_is_used(p_uid uuid, p_account text) returns bigint
language sql stable set search_path = '' as $$
  select case when exists (
    select 1 from public.account where user_id = p_uid and name = p_account and use_account >= 1 and deleted_at is null
    union all
    select 1 from public.credit_cards where user_id = p_uid and name = p_account and use_account >= 1 and deleted_at is null
  ) then 1 else 0 end
$$;

create or replace function public.fb_recompute_balance(p_uid uuid, p_name text) returns void
language plpgsql set search_path = '' as $$
declare total double precision;
begin
  if p_name is null or p_name = '' then return; end if;
  select coalesce(sum(case when i_e = 1 then value else -value end), 0) into total
  from public.income_or_expense
  where user_id = p_uid and account = p_name and deleted_at is null;

  update public.account set value = coalesce(initial_funds, 0) + total
  where user_id = p_uid and name = p_name and value is distinct from coalesce(initial_funds, 0) + total;
  update public.credit_cards set value = total
  where user_id = p_uid and name = p_name and value is distinct from total;
end $$;

create or replace function public.fb_changes(p_uid uuid, p_ids bigint[], p_names text[]) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'income_or_expense', coalesce((select jsonb_agg(to_jsonb(t)) from public.income_or_expense t where t.user_id = p_uid and t."_id" = any(p_ids)), '[]'),
    'account', coalesce((select jsonb_agg(to_jsonb(t)) from public.account t where t.user_id = p_uid and t.name = any(p_names)), '[]'),
    'credit_cards', coalesce((select jsonb_agg(to_jsonb(t)) from public.credit_cards t where t.user_id = p_uid and t.name = any(p_names)), '[]')
  )
$$;

create or replace function public.fb_find_pair(p_uid uuid, r public.income_or_expense) returns bigint
language sql stable set search_path = '' as $$
  select "_id" from public.income_or_expense p
  where p.user_id = p_uid and p.deleted_at is null and p."_id" <> r."_id"
    and p.i_e = 1 - r.i_e and p.account = r.from_or_to and p.from_or_to = r.account
    and p.category = r.category and p.date = r.date
  order by abs(p."_id" - r."_id") limit 1
$$;

create or replace function public.fb_lock_next_id(p_uid uuid) returns bigint
language plpgsql set search_path = '' as $$
declare next_id bigint;
begin
  perform pg_advisory_xact_lock(hashtext(p_uid::text));
  select coalesce(max("_id"), 0) + 1 into next_id from public.income_or_expense where user_id = p_uid;
  return next_id;
end $$;

create or replace function public.fb_insert_row(p_uid uuid, p_id bigint, p_ie bigint, p_value double precision, p_category text,
  p_account text, p_from_or_to text, p_notes text, p_date bigint, p_checked bigint) returns void
language plpgsql set search_path = '' as $$
declare now_ms bigint := public.fb_now_ms();
begin
  insert into public.income_or_expense (user_id, "_id", i_e, value, category, account, date, from_or_to, notes,
    used, "syncState", added_from, creation_time_ms, last_edit_time_ms, bs_state, value_date, checked, is_refund)
  values (p_uid, p_id, p_ie, abs(p_value), p_category, p_account, p_date, coalesce(p_from_or_to, ''), coalesce(p_notes, ''),
    public.fb_is_used(p_uid, p_account), 0, '', now_ms, now_ms, 0, p_date, coalesce(p_checked, 0), 0);
end $$;

create or replace function public.fb_update_row(p_uid uuid, p_id bigint, p_value double precision, p_category text,
  p_account text, p_from_or_to text, p_notes text, p_date bigint, p_checked bigint) returns void
language plpgsql set search_path = '' as $$
begin
  update public.income_or_expense set
    value = abs(p_value), category = p_category, account = p_account, from_or_to = coalesce(p_from_or_to, ''),
    notes = coalesce(p_notes, ''), value_date = case when date = p_date then value_date else p_date end, date = p_date,
    checked = coalesce(p_checked, checked), used = public.fb_is_used(p_uid, p_account),
    last_edit_time_ms = public.fb_now_ms()
  where user_id = p_uid and "_id" = p_id and deleted_at is null;
  if not found then raise exception 'ไม่พบรายการ %', p_id; end if;
end $$;

create or replace function public.fb_check_input(p jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if coalesce((p->>'value')::double precision, 0) <= 0 then raise exception 'จำนวนเงินต้องมากกว่า 0'; end if;
  if coalesce(p->>'date', '') = '' then raise exception 'ไม่มีวันที่'; end if;
end $$;

-- income / expense: p = {id?, i_e, value, category, account, from_or_to, notes, date, checked}
create or replace function public.fb_save_tx(p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  tx_id bigint := (p->>'id')::bigint;
  old_account text;
begin
  perform public.fb_check_input(p);
  if (p->>'i_e')::bigint not in (0, 1) then raise exception 'i_e ต้องเป็น 0 หรือ 1'; end if;
  if coalesce(p->>'account', '') = '' or coalesce(p->>'category', '') = '' then raise exception 'ต้องระบุบัญชีและหมวดหมู่'; end if;

  if tx_id is null then
    tx_id := public.fb_lock_next_id(uid);
    perform public.fb_insert_row(uid, tx_id, (p->>'i_e')::bigint, (p->>'value')::double precision, p->>'category',
      p->>'account', p->>'from_or_to', p->>'notes', (p->>'date')::bigint, (p->>'checked')::bigint);
  else
    select account into old_account from public.income_or_expense where user_id = uid and "_id" = tx_id;
    update public.income_or_expense set i_e = (p->>'i_e')::bigint where user_id = uid and "_id" = tx_id;
    perform public.fb_update_row(uid, tx_id, (p->>'value')::double precision, p->>'category',
      p->>'account', p->>'from_or_to', p->>'notes', (p->>'date')::bigint, (p->>'checked')::bigint);
  end if;

  perform public.fb_recompute_balance(uid, p->>'account');
  perform public.fb_recompute_balance(uid, old_account);
  return public.fb_changes(uid, array[tx_id], array[p->>'account', old_account]);
end $$;

-- transfer / card payment: p = {id?, from, to, value, category, notes, date, checked}
create or replace function public.fb_save_transfer(p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  src_id bigint := (p->>'id')::bigint;
  r public.income_or_expense;
  out_id bigint;
  in_id bigint;
  pair_id bigint;
  names text[] := array[p->>'from', p->>'to'];
begin
  perform public.fb_check_input(p);
  if coalesce(p->>'from', '') = '' or coalesce(p->>'to', '') = '' or p->>'from' = p->>'to' then
    raise exception 'ต้องระบุบัญชีต้นทางและปลายทางที่ต่างกัน';
  end if;

  if src_id is null then
    out_id := public.fb_lock_next_id(uid);
    in_id := out_id + 1;
    perform public.fb_insert_row(uid, out_id, 0, (p->>'value')::double precision, p->>'category',
      p->>'from', p->>'to', p->>'notes', (p->>'date')::bigint, (p->>'checked')::bigint);
    perform public.fb_insert_row(uid, in_id, 1, (p->>'value')::double precision, p->>'category',
      p->>'to', p->>'from', p->>'notes', (p->>'date')::bigint, (p->>'checked')::bigint);
  else
    select * into r from public.income_or_expense where user_id = uid and "_id" = src_id and deleted_at is null;
    if not found then raise exception 'ไม่พบรายการ %', src_id; end if;
    pair_id := public.fb_find_pair(uid, r);
    names := names || array[r.account, r.from_or_to];
    if r.i_e = 0 then out_id := src_id; in_id := pair_id; else out_id := pair_id; in_id := src_id; end if;
    if out_id is not null then
      perform public.fb_update_row(uid, out_id, (p->>'value')::double precision, p->>'category',
        p->>'from', p->>'to', p->>'notes', (p->>'date')::bigint, (p->>'checked')::bigint);
    end if;
    if in_id is not null then
      perform public.fb_update_row(uid, in_id, (p->>'value')::double precision, p->>'category',
        p->>'to', p->>'from', p->>'notes', (p->>'date')::bigint, (p->>'checked')::bigint);
    end if;
  end if;

  perform public.fb_recompute_balance(uid, n) from unnest(names) n;
  return public.fb_changes(uid, array_remove(array[out_id, in_id], null), names);
end $$;

-- delete (soft, both sides of a transfer pair)
create or replace function public.fb_delete_tx(p_id bigint) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  r public.income_or_expense;
  pair_id bigint;
  ids bigint[];
begin
  if uid is null then raise exception 'not authenticated'; end if;
  select * into r from public.income_or_expense where user_id = uid and "_id" = p_id and deleted_at is null;
  if not found then raise exception 'ไม่พบรายการ %', p_id; end if;

  if r.category in ('Transfer between accounts', 'CCARD_Manual_Bill', 'CCARD_Monthly_Bill') then
    pair_id := public.fb_find_pair(uid, r);
  end if;
  ids := array_remove(array[p_id, pair_id], null);

  update public.income_or_expense set deleted_at = now(), last_edit_time_ms = public.fb_now_ms()
  where user_id = uid and "_id" = any(ids);

  perform public.fb_recompute_balance(uid, r.account);
  perform public.fb_recompute_balance(uid, r.from_or_to);
  return public.fb_changes(uid, ids, array[r.account, r.from_or_to]);
end $$;

-- checked toggle for many rows: p = [{id, checked}]
create or replace function public.fb_set_checked(p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare uid uuid := auth.uid(); ids bigint[];
begin
  if uid is null then raise exception 'not authenticated'; end if;
  update public.income_or_expense t set checked = (x->>'checked')::bigint, last_edit_time_ms = public.fb_now_ms()
  from jsonb_array_elements(p) x
  where t.user_id = uid and t."_id" = (x->>'id')::bigint and t.deleted_at is null;
  select array_agg((x->>'id')::bigint) into ids from jsonb_array_elements(p) x;
  return public.fb_changes(uid, ids, array[]::text[]);
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'fb_now_ms()', 'fb_is_used(uuid,text)', 'fb_recompute_balance(uuid,text)', 'fb_changes(uuid,bigint[],text[])',
    'fb_find_pair(uuid,public.income_or_expense)', 'fb_lock_next_id(uuid)',
    'fb_insert_row(uuid,bigint,bigint,double precision,text,text,text,text,bigint,bigint)',
    'fb_update_row(uuid,bigint,double precision,text,text,text,text,bigint,bigint)',
    'fb_check_input(jsonb)', 'fb_save_tx(jsonb)', 'fb_save_transfer(jsonb)', 'fb_delete_tx(bigint)', 'fb_set_checked(jsonb)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
