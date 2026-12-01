-- P5e: transaction templates like Fast Budget — account may be a bank account or a credit card
-- (given by name or by account_id), category by id or name, and reordering.

-- p = {id?, type:'income'|'expense', name, amount, category_id? | category?, account? | account_id?, from_or_to?, note?}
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

  if p ? 'category_id' and p->>'category_id' is not null then
    select name into v_cat from public.categories_table
    where user_id = uid and _id = (p->>'category_id')::bigint and deleted_at is null;
  else
    select name into v_cat from public.categories_table
    where user_id = uid and name = p->>'category' and ei = v_ie and deleted_at is null limit 1;
  end if;
  if v_cat is null then raise exception 'ไม่พบหมวดหมู่'; end if;

  if p ? 'account' and coalesce(p->>'account', '') <> '' then
    select name into v_acc from (
      select name from public.account where user_id = uid and name = p->>'account' and deleted_at is null
      union all
      select name from public.credit_cards where user_id = uid and name = p->>'account' and deleted_at is null) a
    limit 1;
  else
    select name into v_acc from public.account
    where user_id = uid and _id = (p->>'account_id')::bigint and deleted_at is null;
  end if;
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
       (select coalesce(max(position), -1) + 1 from public.recurrent_income_or_expense
        where user_id = uid and i_e = v_ie and deleted_at is null),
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

-- p_ids = template ids (one type) in the new order; positions are 0-based per type like Fast Budget
create or replace function public.fb_reorder_recurrent(p_ids bigint[]) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated'; end if;
  update public.recurrent_income_or_expense r set position = o.pos - 1, updated_at = now()
  from unnest(p_ids) with ordinality as o(id, pos)
  where r.user_id = uid and r._id = o.id and r.deleted_at is null and r.position is distinct from o.pos - 1;
  return jsonb_build_object('recurrent_income_or_expense',
    coalesce((select jsonb_agg(to_jsonb(r))
      from public.recurrent_income_or_expense r where r.user_id = uid and r._id = any(p_ids)), '[]'));
end $$;

do $$
declare f text;
begin
  foreach f in array array['fb_save_recurrent(jsonb)', 'fb_reorder_recurrent(bigint[])'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
