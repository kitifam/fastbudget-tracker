-- P5f: scheduled transactions like Fast Budget (income / expense / transfer with i_e = 2,
-- repeat every N day/week/month/year, number of times, 0 = unlimited). Replaces fb_save_schedule from P5c.

-- p = {id?, type:'income'|'expense'|'transfer', amount, category? (name, not used for transfer), account,
--      from_or_to? (transfer destination), note?, next_run_date:'YYYY-MM-DD', period:0..3, repeat_every, number_of_repeat}
create or replace function public.fb_save_schedule(p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid      uuid   := auth.uid();
  v_id     bigint := (p->>'id')::bigint;
  v_type   text   := p->>'type';
  v_ie     bigint;
  v_value  float  := (p->>'amount')::float;
  v_cat    text;
  v_acc    text;
  v_to     text   := coalesce(p->>'from_or_to', '');
  v_period bigint := coalesce((p->>'period')::bigint, 2);
  v_every  bigint := coalesce((p->>'repeat_every')::bigint, 1);
  v_times  bigint := coalesce((p->>'number_of_repeat')::bigint, 0);
  v_next   bigint;
  v_old    bigint;
  now_ms   bigint := public.fb_now_ms();
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if v_type not in ('income', 'expense', 'transfer') then raise exception 'ประเภทรายการไม่ถูกต้อง'; end if;
  if v_value is null or v_value <= 0 then raise exception 'จำนวนเงินต้องมากกว่า 0'; end if;
  if v_period not between 0 and 3 or v_every < 1 or v_times < 0 then raise exception 'ค่าการทำซ้ำไม่ถูกต้อง'; end if;
  if p->>'next_run_date' is null then raise exception 'กรุณาเลือกวันที่'; end if;

  v_ie := case v_type when 'income' then 1 when 'expense' then 0 else 2 end;

  select name into v_acc from (
    select name from public.account where user_id = uid and name = p->>'account' and deleted_at is null
    union all
    select name from public.credit_cards where user_id = uid and name = p->>'account' and deleted_at is null) a
  limit 1;
  if v_acc is null then raise exception 'ไม่พบบัญชี'; end if;

  if v_type = 'transfer' then
    v_cat := 'Transfer between accounts';
    if not exists (
      select 1 from public.account where user_id = uid and name = v_to and deleted_at is null
      union all
      select 1 from public.credit_cards where user_id = uid and name = v_to and deleted_at is null) then
      raise exception 'ไม่พบบัญชีปลายทาง';
    end if;
    if v_to = v_acc then raise exception 'บัญชีต้นทางและปลายทางต้องไม่เป็นบัญชีเดียวกัน'; end if;
  else
    select name into v_cat from public.categories_table
    where user_id = uid and name = p->>'category' and ei = v_ie and deleted_at is null limit 1;
    if v_cat is null then raise exception 'ไม่พบหมวดหมู่'; end if;
    v_to := coalesce(p->>'from_or_to', '');
  end if;

  v_next := (extract(epoch from (p->>'next_run_date')::date at time zone 'Asia/Bangkok') * 1000)::bigint;

  if v_id is null then
    v_id := public.fb_next_id(uid, 'scheduled_transaction');
    insert into public.scheduled_transaction
      (user_id, _id, i_e, value, category, account, from_or_to, notes,
       period, repeat_every, number_of_repeat, next_date, recurring_day,
       creation_time_ms, last_edit_time_ms, updated_at)
    values
      (uid, v_id, v_ie, v_value, v_cat, v_acc, v_to, coalesce(p->>'note', ''),
       v_period, v_every, v_times, v_next, 0, now_ms, now_ms, now());
  else
    select next_date into v_old from public.scheduled_transaction
    where user_id = uid and _id = v_id and deleted_at is null;
    if not found then raise exception 'ไม่พบรายการล่วงหน้า %', v_id; end if;
    -- same calendar day as before keeps the stored time of day
    if v_old is not null and v_next = (extract(epoch from
        (to_timestamp(v_old / 1000.0) at time zone 'Asia/Bangkok')::date at time zone 'Asia/Bangkok') * 1000)::bigint
    then v_next := v_old; end if;

    update public.scheduled_transaction set
      i_e = v_ie, value = v_value, category = v_cat, account = v_acc, from_or_to = v_to,
      notes = coalesce(p->>'note', ''), period = v_period, repeat_every = v_every,
      number_of_repeat = v_times, next_date = v_next,
      last_edit_time_ms = now_ms, updated_at = now()
    where user_id = uid and _id = v_id and deleted_at is null;
  end if;

  return jsonb_build_object('scheduled_transaction',
    coalesce((select jsonb_agg(to_jsonb(r))
      from public.scheduled_transaction r where r.user_id = uid and r._id = v_id), '[]'));
end $$;

do $$
begin
  revoke execute on function public.fb_save_schedule(jsonb) from public, anon;
  grant execute on function public.fb_save_schedule(jsonb) to authenticated;
end $$;
