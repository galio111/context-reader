\set ON_ERROR_STOP on
begin;
create table if not exists public.personal_dot_grants (
  owner_id uuid primary key references public.personal_todo_workspace(owner_id),
  token_hash text unique not null check (length(token_hash)=64),
  include_sleep boolean not null default false,
  expires_at timestamptz not null
);
create table if not exists public.personal_sleep (
  owner_id uuid not null references public.personal_todo_workspace(owner_id),
  wake_day date not null, started_at timestamptz not null, ended_at timestamptz not null,
  asleep_minutes integer check (asleep_minutes > 0),
  source text not null check (source in ('manual','huawei-manual')),
  primary key(owner_id,wake_day),
  check (ended_at > started_at and ended_at <= started_at + interval '24 hours'),
  check (asleep_minutes is null or asleep_minutes <= extract(epoch from ended_at-started_at)/60),
  check (wake_day=(ended_at at time zone 'Asia/Shanghai')::date)
);
alter table public.personal_dot_grants enable row level security;
alter table public.personal_sleep enable row level security;
revoke all on public.personal_dot_grants,public.personal_sleep from public,anon,authenticated;
grant select,insert,update,delete on public.personal_dot_grants to service_role;
grant select,insert,update on public.personal_sleep to service_role;
notify pgrst,'reload schema';
commit;
