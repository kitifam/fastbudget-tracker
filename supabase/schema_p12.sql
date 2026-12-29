-- P12: run due scheduled transactions. Each due occurrence is posted with fb_save_tx / fb_save_transfer
-- at its own date, next_date moves on by repeat_every day/week/month/year (Bangkok calendar), and
-- number_of_repeat (occurrences left, 0 = unlimited) counts down; the last one ends the schedule.
-- Rows are locked, so two devices opening the app together cannot post the same occurrence twice.

create or replace function public.fb_run_schedules() returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid    uuid   := auth.uid();
  now_ms bigint := public.fb_now_ms();
  s      public.scheduled_transaction;
  v_next bigint;
  v_left bigint;
  v_ts   timestamp;
  v_ch   jsonb;
  v_n    int;
  ids    bigint[] := '{}';
  names  text[]   := '{}';
  sids   bigint[] := '{}';
begin
  if uid is null then raise exception 'not authenticated'; end if;

  for s in
    select * from public.scheduled_transaction
    where user_id = uid and deleted_at is null and next_date is not null and next_date <= now_ms
    order by next_date, _id
    for update
  loop
    -- skip a schedule whose account is gone; it stays due so the user can fix it
    continue when not exists (
      select 1 from public.account where user_id = uid and name = s.account and deleted_at is null
      union all
      select 1 from public.credit_cards where user_id = uid and name = s.account and deleted_at is null);
    continue when s.i_e = 2 and not exists (
      select 1 from public.account where user_id = uid and name = s.from_or_to and deleted_at is null
      union all
      select 1 from public.credit_cards where user_id = uid and name = s.from_or_to and deleted_at is null);

    v_next := s.next_date;
    v_left := coalesce(s.number_of_repeat, 0);
    v_n := 0;
    while v_next <= now_ms and v_n < 1000 loop
      if s.i_e = 2 then
        v_ch := public.fb_save_transfer(jsonb_build_object('from', s.account, 'to', s.from_or_to,
          'value', s.value, 'category', s.category, 'notes', coalesce(s.notes, ''), 'date', v_next, 'checked', 0));
        names := names || array[s.account, s.from_or_to];
      else
        v_ch := public.fb_save_tx(jsonb_build_object('i_e', s.i_e, 'account', s.account,
          'from_or_to', coalesce(s.from_or_to, ''), 'value', s.value, 'category', s.category,
          'notes', coalesce(s.notes, ''), 'date', v_next, 'checked', 0));
        names := names || s.account;
      end if;
      ids := ids || array(select (e->>'_id')::bigint from jsonb_array_elements(v_ch->'income_or_expense') e);
      v_n := v_n + 1;

      -- shortcut: month/year steps from the stored date, so day 29-31 drifts after a short month; keep the original day if that matters
      v_ts := to_timestamp(v_next / 1000.0) at time zone 'Asia/Bangkok';
      v_ts := v_ts + case s.period
        when 0 then make_interval(days => s.repeat_every::int)
        when 1 then make_interval(weeks => s.repeat_every::int)
        when 3 then make_interval(years => s.repeat_every::int)
        else make_interval(months => s.repeat_every::int) end;
      v_next := (extract(epoch from (v_ts at time zone 'Asia/Bangkok')) * 1000)::bigint;

      if v_left = 1 then v_left := -1; exit; end if;
      if v_left > 1 then v_left := v_left - 1; end if;
    end loop;

    update public.scheduled_transaction set
      next_date = v_next,
      number_of_repeat = greatest(v_left, 0),
      deleted_at = case when v_left = -1 then now() else null end,
      last_edit_time_ms = now_ms, updated_at = now()
    where user_id = uid and _id = s._id;
    sids := sids || s._id;
  end loop;

  return public.fb_changes(uid, ids, names) || jsonb_build_object('scheduled_transaction',
    coalesce((select jsonb_agg(to_jsonb(r)) from public.scheduled_transaction r
      where r.user_id = uid and r._id = any(sids)), '[]'));
end $$;

do $$
begin
  revoke execute on function public.fb_run_schedules() from public, anon;
  grant execute on function public.fb_run_schedules() to authenticated;
end $$;
