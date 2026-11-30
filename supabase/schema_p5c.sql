-- P5c: CRUD RPCs for scheduled_transaction, budget, recurrent_income_or_expense

-- ============================================================
-- SCHEDULED TRANSACTION
-- ============================================================

-- p = {id?, type:'income'|'expense', amount, category_id, account_id,
--       frequency:'daily'|'weekly'|'monthly'|'yearly',
--       next_run_date:'YYYY-MM-DD', is_active:bool, note, from_or_to}
-- For partial update (e.g. toggleActive): pass {id, is_active:bool}
create or replace function public.fb_save_schedule(p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid      uuid   := auth.uid();
  v_id     bigint := (p->>'id')::bigint;
  v_ie     bigint;
  v_value  float;
  v_cat    text;
  v_acc    text;
  v_period bigint;
  v_next   bigint;
  v_repeat bigint;
  now_ms   bigint := public.fb_now_ms();
begin
  if uid is null then raise exception 'not authenticated'; end if;

  if v_id is null then
    -- INSERT: all fields required
    if p->>'type' is null or p->>'amount' is null or p->>'category_id' is null
       or p->>'account_id' is null or p->>'next_run_date' is null
    then raise exception 'กรุณากรอกข้อมูลให้ครบถ้วน'; end if;

    v_ie := case when p->>'type' = 'income' then 1 else 0 end;
    v_value := (p->>'amount')::float;
    v_period := case p->>'frequency'
      when 'daily'   then 0
      when 'weekly'  then 1
      when 'yearly'  then 3
      else 2 end;
    v_next := (extract(epoch from (p->>'next_run_date')::date at time zone 'Asia/Bangkok') * 1000)::bigint;
    v_repeat := case when coalesce((p->>'is_active')::bool, true) then 999 else 0 end;

    select name into v_cat from public.categories_table
    where user_id = uid and _id = (p->>'category_id')::bigint and deleted_at is null;
    if v_cat is null then raise exception 'ไม่พบหมวดหมู่'; end if;

    select name into v_acc from public.account
    where user_id = uid and _id = (p->>'account_id')::bigint and deleted_at is null;
    if v_acc is null then raise exception 'ไม่พบบัญชี'; end if;

    v_id := public.fb_next_id(uid, 'scheduled_transaction');
    insert into public.scheduled_transaction
      (user_id, _id, i_e, value, category, account, from_or_to, notes,
       period, repeat_every, number_of_repeat, next_date, recurring_day,
       creation_time_ms, last_edit_time_ms, updated_at)
    values
      (uid, v_id, v_ie, v_value, v_cat, v_acc,
       coalesce(p->>'from_or_to', ''), coalesce(p->>'note', ''),
       v_period, 1, v_repeat, v_next, 0,
       now_ms, now_ms, now());
  else
    -- UPDATE: partial — only update fields that are present in p
    update public.scheduled_transaction set
      i_e = case when p ? 'type'
        then (case when p->>'type' = 'income' then 1::bigint else 0::bigint end)
        else i_e end,
      value = case when p ? 'amount' then (p->>'amount')::float else value end,
      category = case when p ? 'category_id' then (
        select name from public.categories_table
        where user_id = uid and _id = (p->>'category_id')::bigint and deleted_at is null
      ) else category end,
      account = case when p ? 'account_id' then (
        select name from public.account
        where user_id = uid and _id = (p->>'account_id')::bigint and deleted_at is null
      ) else account end,
      period = case when p ? 'frequency' then (case p->>'frequency'
        when 'daily' then 0 when 'weekly' then 1 when 'yearly' then 3 else 2 end)::bigint
        else period end,
      next_date = case when p ? 'next_run_date'
        then (extract(epoch from (p->>'next_run_date')::date at time zone 'Asia/Bangkok') * 1000)::bigint
        else next_date end,
      number_of_repeat = case when p ? 'is_active'
        then (case when (p->>'is_active')::bool
          then greatest(coalesce(number_of_repeat, 1), 1)
          else 0 end)::bigint
        else number_of_repeat end,
      from_or_to = case when p ? 'from_or_to' then p->>'from_or_to' else from_or_to end,
      notes = case when p ? 'note' then p->>'note' else notes end,
      last_edit_time_ms = now_ms,
      updated_at = now()
    where user_id = uid and _id = v_id and deleted_at is null;
    if not found then raise exception 'ไม่พบรายการล่วงหน้า %', v_id; end if;
  end if;

  return jsonb_build_object('scheduled_transaction',
    coalesce((select jsonb_agg(to_jsonb(r))
      from public.scheduled_transaction r where r.user_id = uid and r._id = v_id), '[]'));
end $$;

create or replace function public.fb_delete_schedule(p_id bigint) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated'; end if;
  update public.scheduled_transaction
    set deleted_at = now(), updated_at = now()
  where user_id = uid and _id = p_id and deleted_at is null;
  if not found then raise exception 'ไม่พบรายการล่วงหน้า %', p_id; end if;
  return jsonb_build_object('scheduled_transaction',
    coalesce((select jsonb_agg(to_jsonb(r))
      from public.scheduled_transaction r where r.user_id = uid and r._id = p_id), '[]'));
end $$;

-- ============================================================
-- BUDGET
-- ============================================================

-- p = {id?, category_id, amount, period:'monthly'|'yearly'|'weekly', start_date?:'YYYY-MM-DD', alert_threshold?}
create or replace function public.fb_save_budget(p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid      uuid   := auth.uid();
  v_id     bigint := (p->>'id')::bigint;
  v_cat    text;
  v_value  float  := (p->>'amount')::float;
  v_repeat bigint := case p->>'period'
    when 'weekly' then 2 when 'yearly' then 1 else 0 end;
  v_from   float;
  now_ms   bigint := public.fb_now_ms();
begin
  if uid is null then raise exception 'not authenticated'; end if;

  if v_id is null then
    if (p->>'category_id') is null then raise exception 'กรุณาเลือกหมวดหมู่'; end if;
    if coalesce(v_value, 0) <= 0 then raise exception 'จำนวนเงินต้องมากกว่า 0'; end if;

    select name into v_cat from public.categories_table
    where user_id = uid and _id = (p->>'category_id')::bigint and deleted_at is null;
    if v_cat is null then raise exception 'ไม่พบหมวดหมู่'; end if;

    v_from := case when p->>'start_date' is not null
      then (extract(epoch from (p->>'start_date')::date at time zone 'Asia/Bangkok') * 1000)::float
      else null end;

    v_id := public.fb_next_id(uid, 'budget');
    insert into public.budget
      (user_id, _id, name, category, value, repeat, date_from,
       position, creation_time_ms, last_edit_time_ms, updated_at)
    values
      (uid, v_id, v_cat, v_cat, v_value, v_repeat, v_from,
       (select coalesce(max(position), 0) + 1 from public.budget where user_id = uid),
       now_ms, now_ms, now());
  else
    update public.budget set
      value = coalesce(v_value, value),
      repeat = case when p ? 'period' then v_repeat else repeat end,
      date_from = case when p ? 'start_date' and p->>'start_date' is not null
        then (extract(epoch from (p->>'start_date')::date at time zone 'Asia/Bangkok') * 1000)::float
        else date_from end,
      last_edit_time_ms = now_ms,
      updated_at = now()
    where user_id = uid and _id = v_id and deleted_at is null;
    if not found then raise exception 'ไม่พบงบประมาณ %', v_id; end if;
  end if;

  return jsonb_build_object('budget',
    coalesce((select jsonb_agg(to_jsonb(r))
      from public.budget r where r.user_id = uid and r._id = v_id), '[]'));
end $$;

create or replace function public.fb_delete_budget(p_id bigint) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated'; end if;
  update public.budget
    set deleted_at = now(), updated_at = now()
  where user_id = uid and _id = p_id and deleted_at is null;
  if not found then raise exception 'ไม่พบงบประมาณ %', p_id; end if;
  return jsonb_build_object('budget',
    coalesce((select jsonb_agg(to_jsonb(r))
      from public.budget r where r.user_id = uid and r._id = p_id), '[]'));
end $$;

-- ============================================================
-- RECURRENT (TEMPLATE)
-- ============================================================

-- p = {id?, type:'income'|'expense', name, amount, category_id, account_id, from_or_to?, note?}
create or replace function public.fb_save_recurrent(p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid     uuid   := auth.uid();
  v_id    bigint := (p->>'id')::bigint;
  v_ie    bigint := case when p->>'type' = 'income' then 1 else 0 end;
  v_cat   text;
  v_acc   text;
  v_name  text   := coalesce(p->>'name', '');
  v_value float  := coalesce((p->>'amount')::float, 0);
  now_ms  bigint := public.fb_now_ms();
begin
  if uid is null then raise exception 'not authenticated'; end if;

  select name into v_cat from public.categories_table
  where user_id = uid and _id = (p->>'category_id')::bigint and deleted_at is null;
  if v_cat is null then raise exception 'ไม่พบหมวดหมู่'; end if;

  select name into v_acc from public.account
  where user_id = uid and _id = (p->>'account_id')::bigint and deleted_at is null;
  if v_acc is null then raise exception 'ไม่พบบัญชี'; end if;

  if v_name = '' then v_name := v_cat; end if;

  if v_id is null then
    v_id := public.fb_next_id(uid, 'recurrent_income_or_expense');
    insert into public.recurrent_income_or_expense
      (user_id, _id, i_e, name, value, category, account, from_or_to, notes,
       position, creation_time_ms, last_edit_time_ms, updated_at)
    values
      (uid, v_id, v_ie, v_name, v_value, v_cat, v_acc,
       coalesce(p->>'from_or_to', ''), coalesce(p->>'note', ''),
       (select coalesce(max(position), 0) + 1 from public.recurrent_income_or_expense where user_id = uid),
       now_ms, now_ms, now());
  else
    update public.recurrent_income_or_expense set
      i_e = v_ie,
      name = v_name,
      value = v_value,
      category = v_cat,
      account = v_acc,
      from_or_to = coalesce(p->>'from_or_to', ''),
      notes = coalesce(p->>'note', ''),
      last_edit_time_ms = now_ms,
      updated_at = now()
    where user_id = uid and _id = v_id and deleted_at is null;
    if not found then raise exception 'ไม่พบ template %', v_id; end if;
  end if;

  return jsonb_build_object('recurrent_income_or_expense',
    coalesce((select jsonb_agg(to_jsonb(r))
      from public.recurrent_income_or_expense r where r.user_id = uid and r._id = v_id), '[]'));
end $$;

create or replace function public.fb_delete_recurrent(p_id bigint) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated'; end if;
  update public.recurrent_income_or_expense
    set deleted_at = now(), updated_at = now()
  where user_id = uid and _id = p_id and deleted_at is null;
  if not found then raise exception 'ไม่พบ template %', p_id; end if;
  return jsonb_build_object('recurrent_income_or_expense',
    coalesce((select jsonb_agg(to_jsonb(r))
      from public.recurrent_income_or_expense r where r.user_id = uid and r._id = p_id), '[]'));
end $$;

-- ============================================================
-- GRANTS
-- ============================================================
do $$
declare f text;
begin
  foreach f in array array[
    'fb_save_schedule(jsonb)', 'fb_delete_schedule(bigint)',
    'fb_save_budget(jsonb)',   'fb_delete_budget(bigint)',
    'fb_save_recurrent(jsonb)','fb_delete_recurrent(bigint)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
