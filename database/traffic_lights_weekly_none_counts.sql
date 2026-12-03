-- Aggregated, account-scoped Traffic Lights analytics for the main dashboard.
-- The caller is the authenticated server route; only service_role may execute this function.
create or replace function public.get_dashboard_traffic_lights(
  p_account_scopes jsonb,
  p_today date
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
with account_scope as (
  select
    scoped.account_id,
    scoped.account_code,
    coalesce(nullif(scoped.account_name, ''), scoped.account_code) as account_name,
    scoped.employee_ids
  from jsonb_to_recordset(coalesce(p_account_scopes, '[]'::jsonb)) as scoped(
    account_id bigint,
    account_code text,
    account_name text,
    employee_ids bigint[]
  )
),
current_roster as (
  select distinct
    scoped.account_id,
    scoped.account_code,
    scoped.account_name,
    assignment.employee_id
  from account_scope as scoped
  join public.employee_assignments as assignment
    on assignment.account_id = scoped.account_id
   and assignment.effective_to is null
   and (assignment.effective_from is null or assignment.effective_from <= p_today)
   and (scoped.employee_ids is null or assignment.employee_id = any(scoped.employee_ids))
),
current_week as (
  select (date_trunc('week', p_today::timestamp)::date + 4) as friday
),
current_entries as (
  select
    roster.account_id,
    roster.account_code,
    roster.account_name,
    roster.employee_id,
    entry.value
  from current_roster as roster
  cross join current_week
  left join operation_system.account_traffic_light_entries as entry
    on entry.account_id = roster.account_id
   and entry.employee_id = roster.employee_id
   and entry.assessment_date = current_week.friday
),
account_counts as (
  select
    account_id,
    account_code,
    account_name,
    count(*)::integer as assigned_employees,
    count(*) filter (where value is not null and value <> 'None')::integer as checked_in,
    count(*) filter (where value = 'Okay')::integer as okay,
    count(*) filter (where value = 'Shaky')::integer as shaky,
    count(*) filter (where value = 'Account Removed')::integer as account_removed,
    count(*) filter (where value = 'Terminated')::integer as terminated,
    count(*) filter (where value = 'Resigned')::integer as resigned,
    count(*) filter (where value is null or value = 'None')::integer as none
  from current_entries
  group by account_id, account_code, account_name
),
week_dates as (
  select generated.friday::date as friday
  from current_week
  cross join lateral generate_series(
    current_week.friday - 77,
    current_week.friday,
    interval '7 days'
  ) as generated(friday)
),
weekly_counts as (
  select
    week_dates.friday,
    count(entry.employee_id) filter (where entry.value is not null and entry.value <> 'None')::integer as checked_in,
    count(entry.employee_id) filter (where entry.value = 'Okay')::integer as okay,
    count(entry.employee_id) filter (where entry.value = 'Shaky')::integer as shaky,
    count(entry.employee_id) filter (where entry.value = 'Account Removed')::integer as account_removed,
    count(entry.employee_id) filter (where entry.value = 'Terminated')::integer as terminated,
    count(entry.employee_id) filter (where entry.value = 'Resigned')::integer as resigned,
    count(roster.employee_id) filter (where entry.employee_id is null or entry.value = 'None')::integer as none
  from week_dates
  left join lateral (
    select distinct scoped.account_id, assignment.employee_id
    from public.employee_assignments as assignment
    join account_scope as scoped on scoped.account_id = assignment.account_id
    where (assignment.effective_from is null or assignment.effective_from <= week_dates.friday)
      and (assignment.effective_to is null or assignment.effective_to >= week_dates.friday)
      and (scoped.employee_ids is null or assignment.employee_id = any(scoped.employee_ids))
  ) as roster on true
  left join operation_system.account_traffic_light_entries as entry
    on entry.account_id = roster.account_id
   and entry.employee_id = roster.employee_id
   and entry.assessment_date = week_dates.friday
  group by week_dates.friday
)
select jsonb_build_object(
  'asOfDate', p_today::text,
  'currentFriday', current_week.friday::text,
  'totals', jsonb_build_object(
    'assignedEmployees', coalesce((select sum(assigned_employees) from account_counts), 0),
    'checkedIn', coalesce((select sum(checked_in) from account_counts), 0),
    'statusCounts', jsonb_build_object(
      'okay', coalesce((select sum(okay) from account_counts), 0),
      'shaky', coalesce((select sum(shaky) from account_counts), 0),
      'accountRemoved', coalesce((select sum(account_removed) from account_counts), 0),
      'terminated', coalesce((select sum(terminated) from account_counts), 0),
      'resigned', coalesce((select sum(resigned) from account_counts), 0),
      'none', coalesce((select sum(none) from account_counts), 0)
    )
  ),
  'accounts', coalesce((
    select jsonb_agg(jsonb_build_object(
      'accountId', scoped.account_id,
      'accountCode', scoped.account_code,
      'accountName', scoped.account_name,
      'assignedEmployees', coalesce(counts.assigned_employees, 0),
      'checkedIn', coalesce(counts.checked_in, 0),
      'statusCounts', jsonb_build_object(
        'okay', coalesce(counts.okay, 0),
        'shaky', coalesce(counts.shaky, 0),
        'accountRemoved', coalesce(counts.account_removed, 0),
        'terminated', coalesce(counts.terminated, 0),
        'resigned', coalesce(counts.resigned, 0),
        'none', coalesce(counts.none, 0)
      )
    ) order by scoped.account_name)
    from account_scope as scoped
    left join account_counts as counts using (account_id, account_code, account_name)
    where coalesce(counts.assigned_employees, 0) > 0
  ), '[]'::jsonb),
  'weeklyTrend', coalesce((
    select jsonb_agg(jsonb_build_object(
      'friday', friday::text,
      'checkedIn', checked_in,
      'statusCounts', jsonb_build_object(
        'okay', okay,
        'shaky', shaky,
        'accountRemoved', account_removed,
        'terminated', terminated,
        'resigned', resigned,
        'none', none
      )
    ) order by friday)
    from weekly_counts
  ), '[]'::jsonb)
)
from current_week;
$$;

revoke all on function public.get_dashboard_traffic_lights(jsonb, date) from public, anon, authenticated;
grant execute on function public.get_dashboard_traffic_lights(jsonb, date) to service_role;
