-- P5d: budgets like Fast Budget — name, several categories (or all), one account (or all), icon,
-- amount history in old_periods ("monthIndex:value#...!yyyymmdd", monthIndex counted from the creation month),
-- and reordering.

-- Format a budget value the way Fast Budget writes it in old_periods (10000, 1234.5)
create or replace function public.fb_budget_num(v double precision) returns text
language sql immutable set search_path = '' as $$
  select case when v = trunc(v) then trunc(v)::bigint::text else v::text end
$$;

-- Months between the budget's creation month and the current month (Asia/Bangkok)
create or replace function public.fb_budget_month_index(p_created_ms bigint) returns bigint
language sql stable set search_path = '' as $$
  with t as (
    select (now() at time zone 'Asia/Bangkok') as n,
           (to_timestamp(coalesce(nullif(p_created_ms, 0), (extract(epoch from now()) * 1000)::bigint) / 1000.0)
              at time zone 'Asia/Bangkok') as c
  )
  select ((extract(year from n) * 12 + extract(month from n)) - (extract(year from c) * 12 + extract(month from c)))::bigint
  from t
$$;

-- Append/replace the current month's amount in old_periods and refresh the "!yyyymmdd" stamp
create or replace function public.fb_budget_periods(p_old text, p_created_ms bigint, p_value double precision) returns text
language plpgsql stable set search_path = '' as $$
declare
  v_idx   bigint := public.fb_budget_month_index(p_created_ms);
  v_today text   := to_char(now() at time zone 'Asia/Bangkok', 'YYYYMMDD');
  v_body  text   := split_part(coalesce(p_old, ''), '!', 1);
  v_parts text[];
  v_last  text;
begin
  if v_body = '' then
    return '0:' || public.fb_budget_num(p_value) || '!' || v_today;
  end if;
  v_parts := string_to_array(v_body, '#');
  v_last  := v_parts[array_length(v_parts, 1)];
  if split_part(v_last, ':', 2) = public.fb_budget_num(p_value) then
    return v_body || '!' || v_today;
  end if;
  if split_part(v_last, ':', 1)::bigint = v_idx then
    v_parts[array_length(v_parts, 1)] := v_idx || ':' || public.fb_budget_num(p_value);
  else
    v_parts := v_parts || (v_idx || ':' || public.fb_budget_num(p_value));
  end if;
  return array_to_string(v_parts, '#') || '!' || v_today;
end $$;

-- p = {id?, name?, categories?: text[] | '_all_categories_', category_id? (old single-category form),
--      account?: text ('' = all accounts), amount, icon_name?}
create or replace function public.fb_save_budget(p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid      uuid   := auth.uid();
  v_id     bigint := (p->>'id')::bigint;
  v_value  float  := (p->>'amount')::float;
  v_cats   text;
  v_name   text   := nullif(trim(coalesce(p->>'name', '')), '');
  v_acc    text   := coalesce(p->>'account', '');
  v_icon   text   := nullif(p->>'icon_name', '');
  v_bad    text;
  v_row    public.budget%rowtype;
  now_ms   bigint := public.fb_now_ms();
begin
  if uid is null then raise exception 'not authenticated'; end if;

  -- categories: list of expense category names, '_all_categories_', or the old single category_id
  if p ? 'categories' then
    if jsonb_typeof(p->'categories') = 'string' and p->>'categories' = '_all_categories_' then
      v_cats := '_all_categories_';
    else
      select string_agg(x, ', ') into v_cats from jsonb_array_elements_text(p->'categories') as x;
      if v_cats is null then raise exception 'กรุณาเลือกหมวดหมู่'; end if;
      select x into v_bad from jsonb_array_elements_text(p->'categories') as x
      where not exists (select 1 from public.categories_table c
                        where c.user_id = uid and c.name = x and c.ei = 0 and c.deleted_at is null)
      limit 1;
      if v_bad is not null then raise exception 'ไม่พบหมวดหมู่ %', v_bad; end if;
    end if;
  elsif p ? 'category_id' then
    select name into v_cats from public.categories_table
    where user_id = uid and _id = (p->>'category_id')::bigint and deleted_at is null;
    if v_cats is null then raise exception 'ไม่พบหมวดหมู่'; end if;
  end if;

  if v_acc <> '' and not exists (
       select 1 from public.account a where a.user_id = uid and a.name = v_acc and a.deleted_at is null
       union all
       select 1 from public.credit_cards c where c.user_id = uid and c.name = v_acc and c.deleted_at is null) then
    raise exception 'ไม่พบบัญชี %', v_acc;
  end if;

  if v_id is null then
    if v_cats is null then raise exception 'กรุณาเลือกหมวดหมู่'; end if;
    if coalesce(v_value, 0) <= 0 then raise exception 'จำนวนเงินต้องมากกว่า 0'; end if;
    if v_cats = '_all_categories_' then v_name := '_all_categories_'; end if;
    v_name := coalesce(v_name, split_part(v_cats, ', ', 1));
    v_id := public.fb_next_id(uid, 'budget');
    insert into public.budget
      (user_id, _id, name, category, value, time, repeat, account, icon_name, icon_id, old_periods,
       position, creation_time_ms, last_edit_time_ms, updated_at)
    values
      (uid, v_id, v_name, v_cats, v_value, 1, null, v_acc, v_icon, case when v_icon is null then null else 1 end,
       public.fb_budget_periods('', now_ms, v_value),
       (select coalesce(max(position), 0) + 1 from public.budget where user_id = uid and deleted_at is null),
       now_ms, now_ms, now());
  else
    select * into v_row from public.budget where user_id = uid and _id = v_id and deleted_at is null;
    if not found then raise exception 'ไม่พบงบประมาณ %', v_id; end if;
    if v_value is not null and v_value <= 0 then raise exception 'จำนวนเงินต้องมากกว่า 0'; end if;
    if v_cats = '_all_categories_' then v_name := '_all_categories_'; end if;

    update public.budget set
      name        = coalesce(v_name, name),
      category    = coalesce(v_cats, category),
      account     = case when p ? 'account' then v_acc else account end,
      icon_name   = case when p ? 'icon_name' then v_icon else icon_name end,
      icon_id     = case when p ? 'icon_name' then (case when v_icon is null then null else 1 end) else icon_id end,
      value       = coalesce(v_value, value),
      old_periods = case when v_value is not null and v_value is distinct from v_row.value
                      then public.fb_budget_periods(v_row.old_periods, v_row.creation_time_ms, v_value)
                      else old_periods end,
      last_edit_time_ms = now_ms,
      updated_at  = now()
    where user_id = uid and _id = v_id;
  end if;

  return jsonb_build_object('budget',
    coalesce((select jsonb_agg(to_jsonb(r))
      from public.budget r where r.user_id = uid and r._id = v_id), '[]'));
end $$;

-- p_ids = budget ids in the new order
create or replace function public.fb_reorder_budget(p_ids bigint[]) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated'; end if;
  update public.budget b set position = o.pos, updated_at = now()
  from unnest(p_ids) with ordinality as o(id, pos)
  where b.user_id = uid and b._id = o.id and b.deleted_at is null and b.position is distinct from o.pos;
  return jsonb_build_object('budget',
    coalesce((select jsonb_agg(to_jsonb(r))
      from public.budget r where r.user_id = uid and r._id = any(p_ids)), '[]'));
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'fb_save_budget(jsonb)', 'fb_reorder_budget(bigint[])',
    'fb_budget_num(double precision)', 'fb_budget_month_index(bigint)',
    'fb_budget_periods(text, bigint, double precision)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
