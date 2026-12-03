-- Stores one account employee check-in for each Friday assessment date.
create schema if not exists operation_system;

create table if not exists operation_system.account_traffic_light_entries (
  id uuid primary key default gen_random_uuid(),
  account_id bigint not null references public.accounts(account_id) on delete cascade,
  employee_id bigint not null references public.employees(id) on delete cascade,
  assessment_date date not null check (extract(dow from assessment_date) = 5),
  value text not null
    check (value in ('Okay', 'Shaky', 'Terminated', 'Resigned', 'Account Removed')),
  remarks text not null default '' check (char_length(remarks) <= 2000),
  updated_by_employee_id bigint not null references public.employees(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, employee_id, assessment_date)
);

create index if not exists account_traffic_light_entries_account_date_idx
  on operation_system.account_traffic_light_entries (account_id, assessment_date);

alter table operation_system.account_traffic_light_entries enable row level security;
revoke all on table operation_system.account_traffic_light_entries from public, anon, authenticated;
grant usage on schema operation_system to service_role;
grant select, insert, update, delete on table operation_system.account_traffic_light_entries to service_role;

create or replace function public.get_account_traffic_light_entries(
  p_account_id bigint,
  p_month_start date,
  p_month_end date,
  p_employee_ids bigint[]
)
returns table(employee_id bigint, assessment_date date, value text, remarks text)
language sql
stable
security invoker
set search_path = ''
as $$
  select entry.employee_id, entry.assessment_date, entry.value, entry.remarks
    from operation_system.account_traffic_light_entries as entry
   where entry.account_id = p_account_id
     and entry.assessment_date >= p_month_start
     and entry.assessment_date < p_month_end
     and entry.employee_id = any(p_employee_ids)
   order by entry.assessment_date, entry.employee_id;
$$;

create or replace function public.save_account_traffic_light_entry(
  p_account_id bigint,
  p_employee_id bigint,
  p_assessment_date date,
  p_value text,
  p_remarks text,
  p_updated_by_employee_id bigint
)
returns table(employee_id bigint, assessment_date date, value text, remarks text)
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if coalesce(nullif(btrim(p_value), ''), 'None') = 'None' then
    delete from operation_system.account_traffic_light_entries as current_entry
     where current_entry.account_id = p_account_id
       and current_entry.employee_id = p_employee_id
       and current_entry.assessment_date = p_assessment_date;
    employee_id := p_employee_id;
    assessment_date := p_assessment_date;
    value := 'None';
    remarks := '';
    return next;
    return;
  end if;

  insert into operation_system.account_traffic_light_entries as current_entry
    (account_id, employee_id, assessment_date, value, remarks, updated_by_employee_id)
  values
    (p_account_id, p_employee_id, p_assessment_date, p_value, p_remarks, p_updated_by_employee_id)
  on conflict on constraint account_traffic_light_entries_account_id_employee_id_assess_key
  do update set
    value = excluded.value,
    remarks = excluded.remarks,
    updated_by_employee_id = excluded.updated_by_employee_id,
    updated_at = now()
  returning current_entry.employee_id, current_entry.assessment_date, current_entry.value, current_entry.remarks
  into employee_id, assessment_date, value, remarks;
  return next;
end;
$$;

create or replace function public.bulk_save_account_traffic_light_entries(
  p_account_id bigint,
  p_employee_ids bigint[],
  p_assessment_date date,
  p_value text,
  p_updated_by_employee_id bigint
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  updated_count integer;
begin
  if coalesce(nullif(btrim(p_value), ''), 'None') = 'None' then
    delete from operation_system.account_traffic_light_entries as current_entry
     where current_entry.account_id = p_account_id
       and current_entry.assessment_date = p_assessment_date
       and current_entry.employee_id = any(p_employee_ids);
    get diagnostics updated_count = row_count;
    return updated_count;
  end if;

  insert into operation_system.account_traffic_light_entries
    (account_id, employee_id, assessment_date, value, updated_by_employee_id)
  select p_account_id, employee_id, p_assessment_date, p_value, p_updated_by_employee_id
    from unnest(p_employee_ids) as employee_ids(employee_id)
  on conflict (account_id, employee_id, assessment_date)
  do update set
    value = excluded.value,
    updated_by_employee_id = excluded.updated_by_employee_id,
    updated_at = now();
  get diagnostics updated_count = row_count;
  return updated_count;
end;
$$;

revoke all on function public.get_account_traffic_light_entries(bigint, date, date, bigint[]) from public, anon, authenticated;
revoke all on function public.save_account_traffic_light_entry(bigint, bigint, date, text, text, bigint) from public, anon, authenticated;
revoke all on function public.bulk_save_account_traffic_light_entries(bigint, bigint[], date, text, bigint) from public, anon, authenticated;
grant execute on function public.get_account_traffic_light_entries(bigint, date, date, bigint[]) to service_role;
grant execute on function public.save_account_traffic_light_entry(bigint, bigint, date, text, text, bigint) to service_role;
grant execute on function public.bulk_save_account_traffic_light_entries(bigint, bigint[], date, text, bigint) to service_role;
