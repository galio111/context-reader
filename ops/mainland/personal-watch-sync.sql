\set ON_ERROR_STOP on
begin;
alter table public.personal_dot_grants add column if not exists include_health boolean not null default false;
alter table public.personal_sleep_connections add column if not exists history_before date;
create table if not exists public.personal_watch_days (
 owner_id uuid references public.personal_todo_workspace(owner_id), day date not null, metrics jsonb not null, raw jsonb not null, primary key(owner_id,day)
);
create table if not exists public.personal_watch_activities (
 owner_id uuid references public.personal_todo_workspace(owner_id), activity_id text not null, day date not null, start_local timestamp not null,
 kind text not null, metrics jsonb not null, raw jsonb not null, source_revision text not null, file_revision text, next_file_check timestamptz not null default now(),
 file_format text, file_data bytea, primary key(owner_id,activity_id)
);
create index if not exists personal_watch_activities_day on public.personal_watch_activities(owner_id,day desc,start_local desc);
alter table public.personal_watch_days enable row level security;
alter table public.personal_watch_activities enable row level security;
revoke all on public.personal_watch_days,public.personal_watch_activities from public,anon,authenticated;
grant select,insert,update on public.personal_watch_days,public.personal_watch_activities to service_role;

create or replace function public.apply_personal_watch_sync(p_owner uuid,p_binding uuid,p_started timestamptz,p_rows jsonb,p_days jsonb,p_activities jsonb,p_before date,p_error text)
returns boolean language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
 if not public.apply_personal_sleep_sync(p_owner,p_binding,p_started,p_rows,p_error) then return false; end if;
 if p_error is not null then return true; end if;
 insert into public.personal_watch_days(owner_id,day,metrics,raw)
 select p_owner,j.day,j.metrics,j.raw from jsonb_to_recordset(p_days) as j(day date,metrics jsonb,raw jsonb)
 on conflict(owner_id,day) do update set metrics=personal_watch_days.metrics || excluded.metrics,raw=excluded.raw;
 insert into public.personal_watch_activities(owner_id,activity_id,day,start_local,kind,metrics,raw,source_revision)
 select p_owner,j.activity_id,j.day,j.start_local,j.kind,j.metrics,j.raw,j.source_revision from jsonb_to_recordset(p_activities)
 as j(activity_id text,day date,start_local timestamp,kind text,metrics jsonb,raw jsonb,source_revision text)
 on conflict(owner_id,activity_id) do update set day=excluded.day,start_local=excluded.start_local,kind=excluded.kind,
 metrics=personal_watch_activities.metrics || excluded.metrics,raw=excluded.raw,source_revision=excluded.source_revision,
 next_file_check=case when personal_watch_activities.source_revision<>excluded.source_revision then now() else personal_watch_activities.next_file_check end;
 update public.personal_sleep_connections set history_before=p_before where owner_id=p_owner;
 return true;
end; $$;
create or replace function public.finish_personal_watch_file(p_owner uuid,p_binding uuid,p_activity text,p_revision text,p_format text,p_file text,p_retry timestamptz)
returns boolean language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
 perform 1 from public.personal_sleep_connections where owner_id=p_owner and binding_id=p_binding for update;
 if not found or not public.personal_todo_owner_active(p_owner) then return false; end if;
 update public.personal_watch_activities set file_data=coalesce(decode(p_file,'base64'),file_data),
 file_format=coalesce(p_format,file_format),file_revision=case when p_file is null then file_revision else p_revision end,next_file_check=p_retry
 where owner_id=p_owner and activity_id=p_activity and source_revision=p_revision;
 return found;
end; $$;
revoke all on function public.apply_personal_watch_sync(uuid,uuid,timestamptz,jsonb,jsonb,jsonb,date,text),
 public.finish_personal_watch_file(uuid,uuid,text,text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.apply_personal_watch_sync(uuid,uuid,timestamptz,jsonb,jsonb,jsonb,date,text),
 public.finish_personal_watch_file(uuid,uuid,text,text,text,text,timestamptz) to service_role;
create table if not exists public.personal_watch_chunks(
 owner_id uuid references public.personal_todo_workspace(owner_id),digest text not null,bytes bytea not null,
 created_at timestamptz not null default now(),primary key(owner_id,digest),check(octet_length(bytes) between 1 and 2097152)
);
create table if not exists public.personal_watch_exports(
 owner_id uuid references public.personal_todo_workspace(owner_id),digest text not null,filename text not null,size bigint not null,
 chunks text[] not null,created_at timestamptz not null default now(),primary key(owner_id,digest)
);
alter table public.personal_watch_chunks enable row level security;
alter table public.personal_watch_exports enable row level security;
revoke all on public.personal_watch_chunks,public.personal_watch_exports from public,anon,authenticated;
grant select,insert on public.personal_watch_chunks,public.personal_watch_exports to service_role;
create or replace function public.commit_personal_watch_export(p_owner uuid,p_digest text,p_name text,p_size bigint,p_chunks text[])
returns boolean language plpgsql security invoker set search_path=pg_catalog,public as $$
declare total bigint; entries integer;
begin
 if not public.personal_todo_owner_active(p_owner) or cardinality(p_chunks) not between 1 and 1024 then return false; end if;
 select count(c.digest),sum(octet_length(c.bytes)) into entries,total from unnest(p_chunks) as f(digest)
 left join public.personal_watch_chunks c on c.owner_id=p_owner and c.digest=f.digest;
 if entries<>cardinality(p_chunks) or total is distinct from p_size then return false; end if;
 insert into public.personal_watch_exports(owner_id,digest,filename,size,chunks) values(p_owner,p_digest,p_name,p_size,p_chunks)
 on conflict(owner_id,digest) do nothing;
 return true;
end; $$;
revoke all on function public.commit_personal_watch_export(uuid,text,text,bigint,text[]) from public,anon,authenticated;
grant execute on function public.commit_personal_watch_export(uuid,text,text,bigint,text[]) to service_role;
create or replace function public.personal_watch_week(p_owner uuid,p_today date)
returns jsonb language sql stable security invoker set search_path=pg_catalog,public as $$
 select jsonb_build_object('steps',sum((metrics->>'steps')::numeric),'step_days',count(metrics->>'steps'),
 'nights',(select count(*) from public.personal_sleep_totals where owner_id=p_owner and wake_day between p_today-6 and p_today),
 'workouts',(select count(*) from public.personal_watch_activities where owner_id=p_owner and day between p_today-6 and p_today),
 'distance',(select sum((metrics->>'distance')::numeric) from public.personal_watch_activities where owner_id=p_owner and day between p_today-6 and p_today))
 from public.personal_watch_days where owner_id=p_owner and day between p_today-6 and p_today;
$$;
revoke all on function public.personal_watch_week(uuid,date) from public,anon,authenticated;
grant execute on function public.personal_watch_week(uuid,date) to service_role;
notify pgrst,'reload schema';
commit;
