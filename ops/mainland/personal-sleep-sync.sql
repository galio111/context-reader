\set ON_ERROR_STOP on
begin;
create table if not exists public.personal_sleep_connections (
  owner_id uuid primary key references public.personal_todo_workspace(owner_id),
  binding_id uuid not null,
  sealed_key text not null,
  last_checked timestamptz,
  last_error text
);
create table if not exists public.personal_sleep_totals (
  owner_id uuid not null references public.personal_todo_workspace(owner_id),
  wake_day date not null,
  asleep_minutes integer not null check(asleep_minutes between 1 and 1440),
  primary key(owner_id,wake_day)
);
alter table public.personal_sleep_connections enable row level security;
alter table public.personal_sleep_totals enable row level security;
revoke all on public.personal_sleep_connections, public.personal_sleep_totals from public, anon, authenticated;
grant select,insert,update,delete on public.personal_sleep_connections to service_role;
grant select,insert,update on public.personal_sleep_totals to service_role;

create or replace function public.apply_personal_sleep_sync(p_owner uuid,p_binding uuid,p_started timestamptz,p_rows jsonb,p_error text)
returns boolean language plpgsql security invoker set search_path=pg_catalog, public as $$
begin
  perform 1 from public.personal_sleep_connections
    where owner_id=p_owner and binding_id=p_binding and (last_checked is null or last_checked <= p_started) for update;
  if not found or not public.personal_todo_owner_active(p_owner) then return false; end if;
  if p_error is null then
    insert into public.personal_sleep_totals(owner_id,wake_day,asleep_minutes)
    select p_owner,j.day,j.minutes from jsonb_to_recordset(p_rows) as j(day date,minutes integer)
    on conflict(owner_id,wake_day) do update set asleep_minutes=excluded.asleep_minutes;
  end if;
  update public.personal_sleep_connections set last_checked=p_started,last_error=p_error where owner_id=p_owner;
  return true;
end;
$$;
revoke all on function public.apply_personal_sleep_sync(uuid,uuid,timestamptz,jsonb,text) from public,anon,authenticated;
grant execute on function public.apply_personal_sleep_sync(uuid,uuid,timestamptz,jsonb,text) to service_role;
notify pgrst,'reload schema';
commit;
