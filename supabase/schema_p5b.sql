-- P5b: manage categories (rename with cascade + add + delete)

-- Check if a category name is referenced in active transactions
create or replace function public.fb_category_in_use(p_uid uuid, p_name text, p_ei bigint) returns text
language sql stable set search_path = '' as $$
  select case
    when exists (select 1 from public.income_or_expense where user_id = p_uid and deleted_at is null
                 and i_e = p_ei and category = p_name)
      then 'มีรายการใช้หมวดหมู่นี้อยู่'
    when exists (select 1 from public.budget where user_id = p_uid and deleted_at is null
                 and category = p_name)
      then 'มีงบประมาณใช้หมวดหมู่นี้'
    when exists (select 1 from public.scheduled_transaction where user_id = p_uid and deleted_at is null
                 and category = p_name)
      then 'มีรายการตั้งเวลาใช้หมวดหมู่นี้'
    when exists (select 1 from public.recurrent_income_or_expense where user_id = p_uid and deleted_at is null
                 and category = p_name)
      then 'มี template ใช้หมวดหมู่นี้'
    when exists (select 1 from public.rules_table where user_id = p_uid and deleted_at is null
                 and rule_category = p_name)
      then 'มี rule ใช้หมวดหมู่นี้'
    else null end
$$;

-- Cascade rename across all tables (ei-filtered for income_or_expense)
create or replace function public.fb_rename_category_refs(p_uid uuid, p_old text, p_new text, p_ei bigint) returns void
language plpgsql set search_path = '' as $$
begin
  update public.income_or_expense
    set category = p_new
    where user_id = p_uid and i_e = p_ei and category = p_old;
  update public.income_or_expense
    set multi_category = public.fb_replace_in_list(multi_category, p_old, p_new)
    where user_id = p_uid and i_e = p_ei
      and multi_category is not null and (', ' || multi_category || ', ') like ('%, ' || p_old || ', %');
  update public.budget
    set category = p_new
    where user_id = p_uid and category = p_old;
  update public.scheduled_transaction
    set category = p_new
    where user_id = p_uid and category = p_old;
  update public.scheduled_transaction
    set multi_category = public.fb_replace_in_list(multi_category, p_old, p_new)
    where user_id = p_uid
      and multi_category is not null and (', ' || multi_category || ', ') like ('%, ' || p_old || ', %');
  update public.recurrent_income_or_expense
    set category = p_new
    where user_id = p_uid and category = p_old;
  update public.recurrent_income_or_expense
    set multi_category = public.fb_replace_in_list(multi_category, p_old, p_new)
    where user_id = p_uid
      and multi_category is not null and (', ' || multi_category || ', ') like ('%, ' || p_old || ', %');
  update public.rules_table
    set rule_category = p_new
    where user_id = p_uid and rule_category = p_old;
end $$;

-- p = {id?, name, ei, parent_id}
-- ei: 0=expense, 1=income; parent_id: 0 or null = top-level, >0 = child
create or replace function public.fb_save_category(p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  cat_id bigint := (p->>'id')::bigint;
  new_name text := trim(p->>'name');
  p_ei bigint := (p->>'ei')::bigint;
  p_parent bigint := coalesce((p->>'parent_id')::bigint, 0);
  old_name text;
  now_ms bigint := public.fb_now_ms();
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if coalesce(new_name, '') = '' then raise exception 'กรุณาใส่ชื่อหมวดหมู่'; end if;
  if new_name <> p->>'name' then raise exception 'ชื่อต้องไม่มีช่องว่างหน้า/หลัง'; end if;

  -- Duplicate check: same name, same ei, same parent_id, exclude self
  if exists (
    select 1 from public.categories_table
    where user_id = uid and name = new_name and ei = p_ei and parent_id = p_parent
      and deleted_at is null and (cat_id is null or "_id" <> cat_id)
  ) then
    raise exception 'มีหมวดหมู่ชื่อ "%" ในระดับนี้อยู่แล้ว', new_name;
  end if;

  if cat_id is null then
    -- Insert new category
    cat_id := public.fb_next_id(uid, 'categories_table');
    insert into public.categories_table
      (user_id, "_id", name, ei, parent_id, icon_name, icon_in_apk, position, creation_time_ms, last_edit_time_ms, "syncState")
    values (
      uid, cat_id, new_name, p_ei, p_parent,
      '', 0,
      (select coalesce(max(position), 0) + 1 from public.categories_table where user_id = uid and ei = p_ei and parent_id = p_parent),
      now_ms, now_ms, 0
    );
  else
    -- Edit existing
    select name into old_name from public.categories_table
    where user_id = uid and "_id" = cat_id and deleted_at is null;
    if not found then raise exception 'ไม่พบหมวดหมู่ %', cat_id; end if;

    if old_name <> new_name then
      -- Cascade rename references
      perform public.fb_rename_category_refs(uid, old_name, new_name, p_ei);

      -- If this is a top-level category (parent_id=0), also rename children sharing the same old name
      if p_parent = 0 then
        update public.categories_table
          set name = new_name, last_edit_time_ms = now_ms
          where user_id = uid and parent_id = cat_id and name = old_name and deleted_at is null;
        -- Cascade those renamed children's refs too
        perform public.fb_rename_category_refs(uid, old_name, new_name, p_ei);
      end if;

      update public.categories_table
        set name = new_name, last_edit_time_ms = now_ms
        where user_id = uid and "_id" = cat_id;
    end if;
  end if;

  return jsonb_build_object('id', cat_id);
end $$;

-- Soft delete a category (and its children) if not referenced
create or replace function public.fb_delete_category(p_id bigint) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  cat_name text;
  cat_ei bigint;
  reason text;
  child record;
begin
  if uid is null then raise exception 'not authenticated'; end if;

  select name, ei into cat_name, cat_ei from public.categories_table
  where user_id = uid and "_id" = p_id and deleted_at is null;
  if not found then raise exception 'ไม่พบหมวดหมู่ %', p_id; end if;

  -- Check self
  reason := public.fb_category_in_use(uid, cat_name, cat_ei);
  if reason is not null then raise exception 'ลบไม่ได้: %', reason; end if;

  -- Check and delete children
  for child in
    select "_id", name from public.categories_table
    where user_id = uid and parent_id = p_id and deleted_at is null
  loop
    reason := public.fb_category_in_use(uid, child.name, cat_ei);
    if reason is not null then
      raise exception 'ลบไม่ได้: หมวดย่อย "%" มีรายการอ้างถึง (%)', child.name, reason;
    end if;
    update public.categories_table set deleted_at = now() where user_id = uid and "_id" = child."_id";
  end loop;

  update public.categories_table set deleted_at = now() where user_id = uid and "_id" = p_id;
  return jsonb_build_object('id', p_id);
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'fb_category_in_use(uuid,text,bigint)',
    'fb_rename_category_refs(uuid,text,text,bigint)',
    'fb_save_category(jsonb)',
    'fb_delete_category(bigint)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
