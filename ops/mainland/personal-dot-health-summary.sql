\set ON_ERROR_STOP on
begin;
alter table public.personal_dot_grants
  add column if not exists include_health_summary boolean not null default false;
notify pgrst,'reload schema';
commit;
