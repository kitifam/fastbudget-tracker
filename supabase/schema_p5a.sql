-- P5a: manage accounts and credit cards (add / edit / rename cascade / close / delete)

create or replace function public.fb_name_taken(p_uid uuid, p_name text, p_table text, p_id bigint) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.account where user_id = p_uid and name = p_name and deleted_at is null
                   and not (p_table = 'account' and "_id" = p_id))
      or exists (select 1 from public.credit_cards where user_id = p_uid and name = p_name and deleted_at is null
                   and not (p_table = 'credit_cards' and "_id" = p_id))
$$;

create or replace function public.fb_replace_in_list(p_list text, p_old text, p_new text) returns text
language sql immutable set search_path = '' as $$
  select array_to_string(array(
    select case when x = p_old then p_new else x end from unnest(string_to_array(p_list, ', ')) x
  ), ', ')
$$;

create or replace function public.fb_rename_account_refs(p_uid uuid, p_old text, p_new text) returns void
language plpgsql set search_path = '' as $$
begin
  update public.income_or_expense set account = p_new where user_id = p_uid and account = p_old;
  update public.income_or_expense set from_or_to = p_new
    where user_id = p_uid and from_or_to = p_old
      and category in ('Transfer between accounts', 'CCARD_Manual_Bill', 'CCARD_Monthly_Bill');
  update public.credit_cards set associated_account = p_new where user_id = p_uid and associated_account = p_old;
  update public.scheduled_transaction set account = p_new where user_id = p_uid and account = p_old;
  update public.scheduled_transaction set from_or_to = p_new where user_id = p_uid and from_or_to = p_old;
  update public.recurrent_income_or_expense set account = p_new where user_id = p_uid and account = p_old;
  update public.recurrent_income_or_expense set from_or_to = p_new where user_id = p_uid and from_or_to = p_old;
  update public.account_values_cache set related_account_name = p_new where user_id = p_uid and related_account_name = p_old;
  update public.debts set account = p_new where user_id = p_uid and account = p_old;
  update public.pending_conf_trs set account = p_new where user_id = p_uid and account = p_old;
  update public.budget set account = public.fb_replace_in_list(account, p_old, p_new)
    where user_id = p_uid and (', ' || account || ', ') like ('%, ' || p_old || ', %');
end $$;

create or replace function public.fb_sync_used(p_uid uuid, p_name text) returns void
language plpgsql set search_path = '' as $$
declare u bigint := public.fb_is_used(p_uid, p_name);
begin
  update public.income_or_expense set used = u where user_id = p_uid and account = p_name and used is distinct from u;
end $$;

create or replace function public.fb_account_in_use(p_uid uuid, p_name text) returns text
language sql stable set search_path = '' as $$
  select case
    when exists (select 1 from public.income_or_expense where user_id = p_uid and deleted_at is null
                 and (account = p_name or (from_or_to = p_name and category in ('Transfer between accounts', 'CCARD_Manual_Bill', 'CCARD_Monthly_Bill'))))
      then 'มีรายการบันทึกอยู่'
    when exists (select 1 from public.credit_cards where user_id = p_uid and deleted_at is null and associated_account = p_name)
      then 'มีบัตรเครดิตผูกกับบัญชีนี้'
    when exists (select 1 from public.scheduled_transaction where user_id = p_uid and deleted_at is null and (account = p_name or from_or_to = p_name))
      then 'มีรายการตั้งเวลาใช้บัญชีนี้'
    when exists (select 1 from public.recurrent_income_or_expense where user_id = p_uid and deleted_at is null and (account = p_name or from_or_to = p_name))
      then 'มี template ใช้บัญชีนี้'
    else null end
$$;

create or replace function public.fb_next_id(p_uid uuid, p_table text) returns bigint
language plpgsql set search_path = '' as $$
declare next_id bigint;
begin
  perform pg_advisory_xact_lock(hashtext(p_uid::text || p_table));
  execute format('select coalesce(max("_id"), 0) + 1 from public.%I where user_id = $1', p_table) into next_id using p_uid;
  return next_id;
end $$;

create or replace function public.fb_check_name(p_uid uuid, p_name text, p_table text, p_id bigint) returns void
language plpgsql set search_path = '' as $$
begin
  if p_uid is null then raise exception 'not authenticated'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'กรุณาใส่ชื่อ'; end if;
  if p_name <> trim(p_name) then raise exception 'ชื่อต้องไม่มีช่องว่างหน้า/หลัง'; end if;
  if public.fb_name_taken(p_uid, p_name, p_table, p_id) then raise exception 'มีบัญชีหรือบัตรชื่อ "%" อยู่แล้ว', p_name; end if;
end $$;

-- p = {id?, name, initial_funds, notes, use_account}
create or replace function public.fb_save_account(p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  acc_id bigint := (p->>'id')::bigint;
  new_name text := p->>'name';
  old_name text;
  now_ms bigint := public.fb_now_ms();
begin
  perform public.fb_check_name(uid, new_name, 'account', acc_id);

  if acc_id is null then
    acc_id := public.fb_next_id(uid, 'account');
    insert into public.account (user_id, "_id", name, value, initial_funds, notes, use_account, position, currency,
      exchange_rate, "syncState", automatic_exrate_update, creation_time_ms, last_edit_time_ms)
    values (uid, acc_id, new_name, 0, coalesce((p->>'initial_funds')::double precision, 0), coalesce(p->>'notes', ''),
      coalesce((p->>'use_account')::bigint, 1),
      (select coalesce(max(position), 0) + 1 from public.account where user_id = uid),
      'THB - ฿', 1, 0, 1, now_ms, now_ms);
  else
    select name into old_name from public.account where user_id = uid and "_id" = acc_id and deleted_at is null;
    if not found then raise exception 'ไม่พบบัญชี %', acc_id; end if;
    if old_name <> new_name then perform public.fb_rename_account_refs(uid, old_name, new_name); end if;
    update public.account set name = new_name,
      initial_funds = coalesce((p->>'initial_funds')::double precision, initial_funds),
      notes = coalesce(p->>'notes', notes),
      use_account = coalesce((p->>'use_account')::bigint, use_account),
      last_edit_time_ms = now_ms
    where user_id = uid and "_id" = acc_id;
  end if;

  perform public.fb_sync_used(uid, new_name);
  perform public.fb_recompute_balance(uid, new_name);
  return jsonb_build_object('id', acc_id);
end $$;

-- p = {id?, name, associated_account, amount_limit, interest_rate, starting_day, payment_day, notes, use_account}
create or replace function public.fb_save_card(p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  card_id bigint := (p->>'id')::bigint;
  new_name text := p->>'name';
  old_name text;
  now_ms bigint := public.fb_now_ms();
begin
  perform public.fb_check_name(uid, new_name, 'credit_cards', card_id);
  if not exists (select 1 from public.account where user_id = uid and name = p->>'associated_account' and deleted_at is null) then
    raise exception 'กรุณาเลือกบัญชีที่ใช้จ่ายบัตร';
  end if;
  if coalesce((p->>'starting_day')::int, 1) not between 1 and 31 or coalesce((p->>'payment_day')::int, 1) not between 1 and 31 then
    raise exception 'วันตัดรอบ/วันครบกำหนดต้องอยู่ระหว่าง 1-31';
  end if;

  if card_id is null then
    card_id := public.fb_next_id(uid, 'credit_cards');
    insert into public.credit_cards (user_id, "_id", name, associated_account, amount_limit, interest_rate, starting_day,
      payment_day, position, currency, exchange_rate, notes, "syncState", use_account, creation_time_ms, last_edit_time_ms,
      value, limit_and_scheduled_tr, card_type)
    values (uid, card_id, new_name, p->>'associated_account', coalesce((p->>'amount_limit')::double precision, 0),
      coalesce((p->>'interest_rate')::double precision, 0), coalesce((p->>'starting_day')::bigint, 1),
      coalesce((p->>'payment_day')::bigint, 1),
      (select coalesce(max(position), 0) + 1 from public.credit_cards where user_id = uid),
      'THB - ฿', 1, coalesce(p->>'notes', ''), 0, coalesce((p->>'use_account')::bigint, 1), now_ms, now_ms, 0, 0, 0);
  else
    select name into old_name from public.credit_cards where user_id = uid and "_id" = card_id and deleted_at is null;
    if not found then raise exception 'ไม่พบบัตร %', card_id; end if;
    if old_name <> new_name then perform public.fb_rename_account_refs(uid, old_name, new_name); end if;
    update public.credit_cards set name = new_name,
      associated_account = p->>'associated_account',
      amount_limit = coalesce((p->>'amount_limit')::double precision, amount_limit),
      interest_rate = coalesce((p->>'interest_rate')::double precision, interest_rate),
      starting_day = coalesce((p->>'starting_day')::bigint, starting_day),
      payment_day = coalesce((p->>'payment_day')::bigint, payment_day),
      notes = coalesce(p->>'notes', notes),
      use_account = coalesce((p->>'use_account')::bigint, use_account),
      last_edit_time_ms = now_ms
    where user_id = uid and "_id" = card_id;
  end if;

  perform public.fb_sync_used(uid, new_name);
  perform public.fb_recompute_balance(uid, new_name);
  return jsonb_build_object('id', card_id);
end $$;

-- delete only when nothing references it; otherwise the caller should close it (use_account = 0)
create or replace function public.fb_delete_account(p_table text, p_id bigint) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  acc_name text;
  reason text;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if p_table not in ('account', 'credit_cards') then raise exception 'invalid table'; end if;
  execute format('select name from public.%I where user_id = $1 and "_id" = $2 and deleted_at is null', p_table)
    into acc_name using uid, p_id;
  if acc_name is null then raise exception 'ไม่พบรายการ %', p_id; end if;

  reason := public.fb_account_in_use(uid, acc_name);
  if reason is not null then raise exception 'ลบไม่ได้: % (ใช้ "ปิดบัญชี" แทน)', reason; end if;

  execute format('update public.%I set deleted_at = now() where user_id = $1 and "_id" = $2', p_table) using uid, p_id;
  update public.account_values_cache set deleted_at = now() where user_id = uid and related_account_name = acc_name;
  return jsonb_build_object('id', p_id);
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'fb_name_taken(uuid,text,text,bigint)', 'fb_replace_in_list(text,text,text)', 'fb_rename_account_refs(uuid,text,text)',
    'fb_sync_used(uuid,text)', 'fb_account_in_use(uuid,text)', 'fb_next_id(uuid,text)', 'fb_check_name(uuid,text,text,bigint)',
    'fb_save_account(jsonb)', 'fb_save_card(jsonb)', 'fb_delete_account(text,bigint)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
