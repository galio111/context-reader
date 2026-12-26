\set ON_ERROR_STOP on
begin;
create table if not exists public.journal_thumbnails(
 owner_id uuid not null, digest text not null, preview text not null,
 primary key(owner_id,digest));
alter table public.journal_thumbnails enable row level security;
revoke all on public.journal_thumbnails from public,anon,authenticated;
grant select,insert on public.journal_thumbnails to service_role;
create table if not exists public.todo_note_images(
 owner_id uuid not null, digest text not null, content bytea not null, created_at timestamptz default now(),
 primary key(owner_id,digest));
create table if not exists public.study_checks(
 owner_id uuid not null, kind text not null check(kind in ('fixed','context')),
 question text not null, correct boolean not null, answered_at timestamptz default now(),
 primary key(owner_id,kind,question));
alter table public.todo_note_images enable row level security;
alter table public.study_checks enable row level security;
revoke all on public.todo_note_images,public.study_checks from public,anon,authenticated;
grant select,insert on public.todo_note_images,public.study_checks to service_role;

create or replace function public.study_accuracy(p_owner uuid) returns table(day date,kind text,total bigint,hits bigint)
language sql stable security invoker set search_path=pg_catalog,public as $$
 with ranked as (
  select (reviewed_at at time zone 'Asia/Shanghai')::date d, rating>1 ok,
   reviewed_at-(previous->>'last_review')::timestamptz gap,
   row_number() over(partition by card_id,(reviewed_at at time zone 'Asia/Shanghai')::date order by reviewed_at,id) n
  from public.study_reviews where user_id=p_owner and not undone and reviewed_at>=date_trunc('day',now() at time zone 'Asia/Shanghai') at time zone 'Asia/Shanghai'-interval '89 days'
 ), attempts as (
  select d,'daily'::text k,ok from ranked where n=1 and gap>interval '0'
  union all select d,'delay',ok from ranked where n=1 and gap>=interval '7 days'
  union all select (answered_at at time zone 'Asia/Shanghai')::date,kind,correct from public.study_checks where owner_id=p_owner
 ) select d,k,count(*),count(*) filter(where ok) from attempts group by d,k
$$;
revoke all on function public.study_accuracy(uuid) from public,anon,authenticated;
grant execute on function public.study_accuracy(uuid) to service_role;
notify pgrst,'reload schema';
commit;
